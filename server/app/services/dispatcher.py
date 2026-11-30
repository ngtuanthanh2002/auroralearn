"""Điều phối job phân tích audio: ManualDispatcher (mặc định) và KaggleDispatcher.

Kaggle CLI - đã verify (docs https://github.com/Kaggle/kaggle-cli/blob/main/docs/ và source
kaggle 2.2.4 / kagglesdk tải về đọc, KHÔNG chạy):
- `kaggle datasets create -p <folder> [-u] [-q] [-r skip|zip|tar]`; thành công in
  "Your private Dataset is being created. Please check progress at <url>"; lỗi in
  "Dataset creation error: ..." (có thể vẫn exit code 0 -> phải parse stdout).
- dataset-metadata.json: {"title": 6..50 ký tự, "id": "<user>/<slug>", "licenses": [{"name": "other"}]};
  source kiểm tra slug 6..50 ký tự (docs ghi 3..50 -> dùng ràng buộc chặt hơn).
- `kaggle datasets status <user/slug>` in chuỗi `status.name.lower()`; enum trong kagglesdk
  (DatabundleVersionStatus) gồm NOT_YET_PERSISTED, BLOBS_RECEIVED, BLOBS_DECOMPRESSED,
  BLOBS_COPIED_TO_SDS, INDIVIDUAL_BLOBS_COMPRESSED, READY, FAILED... -> chờ "ready", lỗi khi "failed".
  [CẦN VERIFY] response GetDatasetStatus có dùng đúng enum này không (chưa chạy thật).
- `kaggle kernels push -p <folder> [-t <seconds>]`; thành công in
  "Kernel version N successfully pushed.  Please check progress at <url>".
- `kaggle kernels status <user/kernel>` in `<kernel> has status "<status>"` (+ dòng
  `Failure message: "..."` nếu có). status là enum KernelWorkerStatus: QUEUED, RUNNING, COMPLETE,
  ERROR, CANCEL_REQUESTED, CANCEL_ACKNOWLEDGED, NEW_SCRIPT; được in bằng %s nên có thể có dạng
  "KernelWorkerStatus.COMPLETE" -> chuẩn hóa lấy phần sau dấu chấm.
- `kaggle kernels output <user/kernel> -p <path> [-o]`.
- kernel-metadata.json: id, title, code_file, language, kernel_type, is_private, enable_gpu,
  enable_internet, machine_shape, dataset_sources, competition_sources, kernel_sources.

[CẦN VERIFY khi chạy thật] ngay sau `kernels push`, `kernels status` có thể còn trả trạng thái của
phiên bản trước -> chờ tối thiểu `MIN_RUN_BEFORE_COMPLETE_SEC` nếu chưa thấy QUEUED/RUNNING, và
kiểm `status.json.jobId` khớp job.
"""

from __future__ import annotations

import json
import logging
import re
import shutil
import subprocess
import threading
import time
import zipfile
from abc import ABC, abstractmethod
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Optional

from pydantic import ValidationError
from sqlalchemy.engine import Engine
from sqlmodel import Session, select

from app.config import Settings
from app.models import Job, utcnow
from app.services import omr
from app.services.importer import ScoreImportError
from app.services.jobs import complete_job_with_song

logger = logging.getLogger("pianoai.worker")
from app.services.storage import Storage

ACTIVE_STATUSES = ("uploading", "running", "downloading")

CommandRunner = Callable[[list[str], float], "subprocess.CompletedProcess[str]"]


def default_runner(args: list[str], timeout: float) -> "subprocess.CompletedProcess[str]":
    # Danh sách tham số, KHÔNG shell=True.
    return subprocess.run(args, capture_output=True, text=True, timeout=timeout, check=False)


@dataclass
class JobContext:
    engine: Engine
    storage: Storage
    settings: Settings
    stop_event: threading.Event

    def load(self, job_id: str) -> Job:
        with Session(self.engine) as s:
            job = s.get(Job, job_id)
            if job is None:
                raise LookupError(job_id)
            return job

    def update(self, job_id: str, **fields: Any) -> Job:
        with Session(self.engine) as s:
            job = s.get(Job, job_id)
            if job is None:
                raise LookupError(job_id)
            timings = fields.pop("timings_merge", None)
            for k, v in fields.items():
                setattr(job, k, v)
            if timings:
                job.timings = {**(job.timings or {}), **timings}
            job.updated_at = utcnow()
            s.add(job)
            s.commit()
            s.refresh(job)
            return job

    def fail(self, job_id: str, error: str) -> None:
        self.update(job_id, status="failed", error=error, message="Phân tích thất bại", finished_at=utcnow())

    def wait(self, seconds: float) -> bool:
        """Chờ; trả True nếu server đang dừng."""
        return self.stop_event.wait(seconds)


def delete_job_input(storage: Any, job: Job) -> None:
    """Xóa file người dùng gửi lên của một job (thư mục `jobs/{id}/` và đúng khóa ghi trong job)."""
    storage.delete(f"jobs/{job.id}")
    if job.input_key:
        storage.delete(job.input_key)


class Dispatcher(ABC):
    name: str = "base"
    automatic: bool = False

    @abstractmethod
    def initial_message(self) -> str: ...

    def run(self, job_id: str, ctx: JobContext) -> None:
        raise NotImplementedError


class ManualDispatcher(Dispatcher):
    """Không tự chạy gì: admin chạy notebook Kaggle bằng tay rồi upload kết quả."""

    name = "manual"
    automatic = False

    def initial_message(self) -> str:
        return (
            "Chưa cấu hình Kaggle tự động: admin cần chạy notebook phân tích trên Kaggle "
            "rồi upload kết quả qua POST /api/jobs/{id}/result"
        )


class KaggleError(Exception):
    pass


class _Stopped(Exception):
    pass


STATUS_RE = re.compile(r'has status "([^"]+)"')
FAILURE_RE = re.compile(r'Failure message: "(.*)"', re.DOTALL)
PUSH_RE = re.compile(r"Kernel version (\d+) successfully pushed")
DATASET_CREATED_MARK = "is being created"

KERNEL_PENDING = {"QUEUED", "RUNNING", "NEW_SCRIPT"}
KERNEL_DONE = {"COMPLETE"}
KERNEL_FAILED = {"ERROR", "CANCEL_REQUESTED", "CANCEL_ACKNOWLEDGED"}

# Nếu thấy COMPLETE mà chưa từng thấy QUEUED/RUNNING thì chờ ít nhất chừng này giây sau push
# (tránh đọc trạng thái phiên bản cũ) - giá trị khởi điểm, cần tinh chỉnh.
MIN_RUN_BEFORE_COMPLETE_SEC = 90.0


def normalize_kernel_status(raw: str) -> str:
    return raw.strip().split(".")[-1].upper()


def _tail(text: str, n: int = 500) -> str:
    text = (text or "").strip()
    return text[-n:]


class KaggleDispatcher(Dispatcher):
    name = "kaggle"
    automatic = True

    def __init__(
        self,
        settings: Settings,
        runner: Optional[CommandRunner] = None,
        clock: Callable[[], float] = time.time,
    ) -> None:
        if not settings.kaggle_enabled:
            raise ValueError("Thiếu KAGGLE_USERNAME / KAGGLE_KERNEL_SLUG / KAGGLE_CODE_DATASET")
        self.settings = settings
        self.runner = runner or default_runner
        self.clock = clock
        self.username = settings.kaggle_username or ""
        self.kernel_ref = f"{self.username}/{settings.kaggle_kernel_slug}"
        code = settings.kaggle_code_dataset or ""
        self.code_dataset_ref = code if "/" in code else f"{self.username}/{code}"

    def initial_message(self) -> str:
        return "Đang chờ tới lượt chạy trên Kaggle GPU (các job chạy tuần tự)"

    # ------------------------------------------------------------------ CLI
    def _cli(self, args: list[str]) -> str:
        cmd = [self.settings.kaggle_cli, *args]
        try:
            cp = self.runner(cmd, self.settings.kaggle_cli_timeout_sec)
        except FileNotFoundError as e:
            raise KaggleError(f"Không tìm thấy lệnh kaggle ({self.settings.kaggle_cli})") from e
        except subprocess.TimeoutExpired as e:
            raise KaggleError(f"Lệnh `kaggle {' '.join(args[:2])}` quá thời gian") from e
        if cp.returncode != 0:
            raise KaggleError(
                f"Lệnh `kaggle {' '.join(args[:2])}` lỗi (exit {cp.returncode}): {_tail(cp.stderr or cp.stdout)}"
            )
        return cp.stdout or ""

    @staticmethod
    def dataset_slug(job: Job, attempt: int) -> str:
        # chỉ chữ thường, số, gạch nối; dài 27 ký tự (trong khoảng 6..50)
        return f"pianoai-job-{job.id[:12]}-a{attempt}"

    def _status_cli(self, args: list[str], errors: list[int]) -> Optional[str]:
        """Lệnh hỏi trạng thái, chịu được lỗi tạm thời: trả None khi lỗi mà chưa tới ngưỡng lỗi liên tiếp.

        `errors` là bộ đếm (danh sách 1 phần tử) của vòng chờ đang chạy; thành công thì đặt lại về 0.
        """
        try:
            out = self._cli(args)
        except KaggleError as e:
            errors[0] += 1
            if errors[0] >= max(1, self.settings.kaggle_status_max_errors):
                raise
            logger.warning("Kaggle CLI lỗi tạm thời (%d/%d): %s", errors[0], self.settings.kaggle_status_max_errors, e)
            return None
        errors[0] = 0
        return out

    def _delete_dataset(self, dataset_ref: Optional[str]) -> None:
        """Xóa dataset job trên Kaggle (audio / ảnh của người dùng). Cố gắng hết sức, lỗi thì chỉ ghi log."""
        if not dataset_ref or not self.settings.kaggle_delete_job_datasets:
            return
        try:
            self._cli(["datasets", "delete", "-y", dataset_ref])
        except Exception as e:  # dọn dẹp không bao giờ được làm hỏng một job đã xong
            logger.warning("Không xóa được dataset %s trên Kaggle: %s", dataset_ref, e)

    # ------------------------------------------------------------------ run
    def run(self, job_id: str, ctx: JobContext) -> None:
        try:
            job = ctx.load(job_id)
            if job.status in ("queued", "uploading"):
                attempt = job.attempt + 1 if job.status == "uploading" else job.attempt
                if job.status == "uploading":
                    # Khởi động lại giữa lúc tải lên: lần thử trước có thể đã tạo dataset, xóa để khỏi bỏ rơi trên Kaggle.
                    self._delete_dataset(job.kaggle_dataset)
                self._upload_and_push(job, attempt, ctx)
                job = ctx.load(job_id)
            if job.status == "running":
                self._wait_kernel(job, ctx)
                job = ctx.load(job_id)
            if job.status == "downloading":
                self._download_and_finish(job, ctx)
        except _Stopped:
            return  # giữ nguyên trạng thái, worker khôi phục khi khởi động lại
        except KaggleError as e:
            ctx.fail(job_id, str(e))
            # Bản sao file đầu vào + output tải về nằm trong work_dir: trước đây chỉ dọn khi thành công.
            shutil.rmtree(self.settings.work_dir / job_id, ignore_errors=True)
        # Job đã kết thúc (xong hoặc hỏng): dataset trên Kaggle không còn dùng tới.
        try:
            final = ctx.load(job_id)
        except LookupError:
            return
        if final.status in ("succeeded", "failed"):
            self._delete_dataset(final.kaggle_dataset)
        if final.status == "failed" and self.settings.delete_job_input_on_failure:
            # Job hỏng không có nút chạy lại, nên file âm thanh / ảnh sheet gốc không còn dùng tới. Trước 2026-10-05 file
            # này nằm lại mãi trên máy chủ, trái với điều khoản "file gốc bị xóa sau khi xử lý".
            delete_job_input(ctx.storage, final)

    def _upload_and_push(self, job: Job, attempt: int, ctx: JobContext) -> None:
        t0 = self.clock()
        ctx.update(
            job.id,
            status="uploading",
            attempt=attempt,
            dispatcher=self.name,
            started_at=job.started_at or utcnow(),
            message="Đang tải ảnh sheet lên Kaggle" if job.kind == "omr" else "Đang tải audio lên Kaggle",
        )
        work = self.settings.work_dir / job.id / f"a{attempt}"
        shutil.rmtree(work, ignore_errors=True)
        ds_dir = work / "dataset"
        ds_dir.mkdir(parents=True)
        input_name = f"input.{job.input_ext}"
        src = ctx.storage.local_path(job.input_key)
        if not src.is_file():
            raise KaggleError("Không tìm thấy file đầu vào trong storage")
        extra: dict[str, Any] = {}
        if job.kind == "omr":
            # Gửi từng trang thành file riêng, KHÔNG gửi zip: Kaggle tự giải nén file .zip trong dataset và không giữ
            # tên thư mục (gặp 2026-09-19 khi đo oemer), runner sẽ không tìm thấy input.zip.
            with zipfile.ZipFile(src) as zf:
                pages = sorted(n for n in zf.namelist() if n.startswith("page-") and "/" not in n)
                for name in pages:
                    (ds_dir / name).write_bytes(zf.read(name))
            if not pages:
                raise KaggleError("Không có trang ảnh nào trong yêu cầu")
            input_name = pages[0]
            extra["pages"] = pages
        else:
            shutil.copyfile(src, ds_dir / input_name)
        (ds_dir / "job.json").write_text(
            json.dumps(
                {
                    "jobId": job.id,
                    "kind": job.kind,
                    "title": job.title,
                    "artist": job.artist,
                    "inputFile": input_name,
                    **extra,
                    # budgetSec: runner tự dừng đọc thêm trang ảnh trước khi máy chủ hủy job (xem kaggle/runner.py).
                    "options": {"device": "cuda", "budgetSec": int(self.settings.kaggle_job_timeout_sec * 0.8)},
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        slug = self.dataset_slug(job, attempt)
        dataset_ref = f"{self.username}/{slug}"
        (ds_dir / "dataset-metadata.json").write_text(
            json.dumps(
                {
                    "title": f"PianoAI job {job.id[:12]} a{attempt}",
                    "id": dataset_ref,
                    # File của người dùng, KHÔNG phải dữ liệu mở nên không khai CC0-1.0 (dataset vẫn riêng tư và bị
                    # xóa khi job xong). "copyright-authors" có trong docs/datasets_metadata.md nhưng máy chủ Kaggle
                    # TỪ CHỐI ("Please select a valid license", thử thật 2026-11-27): dùng nó từ 2026-10-05 làm MỌI
                    # job hỏng. "other" được nhận và không cấp quyền dùng lại.
                    "licenses": [{"name": "other"}],
                    "description": "Private processing input. All rights belong to the uploader; not for reuse.",
                }
            ),
            encoding="utf-8",
        )
        out = self._cli(["datasets", "create", "-p", str(ds_dir), "-r", "skip"])
        if DATASET_CREATED_MARK not in out:
            raise KaggleError(f"Tạo dataset job thất bại: {_tail(out)}")
        ctx.update(job.id, kaggle_dataset=dataset_ref, message="Đang chờ Kaggle xử lý dataset")
        self._wait_dataset_ready(dataset_ref, ctx)

        runner_src = self.settings.kaggle_runner_path
        if not runner_src.is_file():
            raise KaggleError(f"Không tìm thấy runner Kaggle: {runner_src}")
        k_dir = work / "kernel"
        k_dir.mkdir(parents=True)
        shutil.copyfile(runner_src, k_dir / "runner.py")
        (k_dir / "kernel-metadata.json").write_text(
            json.dumps(self.kernel_metadata(dataset_ref), indent=2), encoding="utf-8"
        )
        out = self._cli(["kernels", "push", "-p", str(k_dir), "-t", str(int(self.settings.kaggle_job_timeout_sec))])
        m = PUSH_RE.search(out)
        if not m:
            raise KaggleError(f"Push kernel thất bại: {_tail(out)}")
        now = self.clock()
        ctx.update(
            job.id,
            status="running",
            message=f"Kernel version {m.group(1)} đã được đẩy lên Kaggle, đang chờ chạy",
            timings_merge={"uploadSec": round(now - t0, 3), "pushedAt": now, "kernelVersion": int(m.group(1))},
        )

    def kernel_metadata(self, job_dataset_ref: str) -> dict[str, Any]:
        return {
            "id": self.kernel_ref,
            "title": self.settings.kaggle_kernel_slug,
            "code_file": "runner.py",
            "language": "python",
            "kernel_type": "script",
            "is_private": True,
            "enable_gpu": True,
            "enable_internet": True,
            "machine_shape": self.settings.kaggle_machine_shape,
            "dataset_sources": [self.code_dataset_ref, job_dataset_ref],
            "competition_sources": [],
            "kernel_sources": [],
        }

    def _wait_dataset_ready(self, dataset_ref: str, ctx: JobContext) -> None:
        t0 = self.clock()
        errors = [0]
        while True:
            if self.clock() - t0 > self.settings.kaggle_dataset_ready_timeout_sec:
                raise KaggleError(f"Quá thời gian chờ dataset {dataset_ref} sẵn sàng")
            out = self._status_cli(["datasets", "status", dataset_ref], errors)
            if out is None:
                if ctx.wait(self.settings.kaggle_poll_interval_sec):
                    raise _Stopped()
                continue
            lines = [ln.strip().lower() for ln in out.splitlines() if ln.strip()]
            status = lines[-1] if lines else ""
            if status == "ready":
                return
            if status in ("error", "failed"):
                raise KaggleError(f"Dataset {dataset_ref} xử lý lỗi trên Kaggle")
            if self.clock() - t0 > self.settings.kaggle_dataset_ready_timeout_sec:
                raise KaggleError(f"Quá thời gian chờ dataset {dataset_ref} sẵn sàng (trạng thái cuối: {status!r})")
            if ctx.wait(self.settings.kaggle_poll_interval_sec):
                raise _Stopped()

    def _wait_kernel(self, job: Job, ctx: JobContext) -> None:
        pushed_at = float((job.timings or {}).get("pushedAt") or self.clock())
        seen_active = False
        last_status: Optional[str] = None
        errors = [0]
        while True:
            elapsed = self.clock() - pushed_at
            if elapsed > self.settings.kaggle_job_timeout_sec:
                raise KaggleError(f"Kernel chạy quá {int(self.settings.kaggle_job_timeout_sec)} giây")
            out = self._status_cli(["kernels", "status", self.kernel_ref], errors)
            if out is None:
                if ctx.wait(self.settings.kaggle_poll_interval_sec):
                    raise _Stopped()
                continue
            m = STATUS_RE.search(out)
            if not m:
                raise KaggleError(f"Không đọc được trạng thái kernel: {_tail(out)}")
            status = normalize_kernel_status(m.group(1))
            if status != last_status:
                last_status = status
                ctx.update(job.id, message=f"Kaggle: {status}")
            if status in KERNEL_PENDING:
                seen_active = True
            elif status in KERNEL_DONE:
                if seen_active or elapsed >= MIN_RUN_BEFORE_COMPLETE_SEC:
                    ctx.update(
                        job.id,
                        status="downloading",
                        message="Đang tải kết quả từ Kaggle",
                        timings_merge={"kernelSec": round(elapsed, 3)},
                    )
                    return
            elif status in KERNEL_FAILED:
                fm = FAILURE_RE.search(out)
                detail = f": {fm.group(1)}" if fm else ""
                raise KaggleError(f"Kernel kết thúc với trạng thái {status}{detail}")
            else:
                raise KaggleError(f"Trạng thái kernel không xác định: {m.group(1)!r}")
            if ctx.wait(self.settings.kaggle_poll_interval_sec):
                raise _Stopped()

    def _download_and_finish(self, job: Job, ctx: JobContext) -> None:
        t0 = self.clock()
        out_dir = self.settings.work_dir / job.id / "output"
        shutil.rmtree(out_dir, ignore_errors=True)
        out_dir.mkdir(parents=True)
        self._cli(["kernels", "output", self.kernel_ref, "-p", str(out_dir), "-o"])
        result_name = "song.musicxml" if job.kind == "omr" else "song.json"
        candidates = sorted(out_dir.rglob("status.json"), key=lambda p: (not (p.parent / result_name).exists(), len(p.parts)))
        if not candidates:
            raise KaggleError("Output kernel không có status.json")
        folder = candidates[0].parent
        try:
            status = json.loads(candidates[0].read_text(encoding="utf-8"))
        except (OSError, ValueError) as e:
            raise KaggleError(f"status.json không đọc được: {e}") from e
        if not isinstance(status, dict):
            raise KaggleError("status.json không đúng định dạng")
        if status.get("jobId") != job.id:
            raise KaggleError(
                f"Output kernel thuộc job khác ({status.get('jobId')!r}) - kernel có thể đã chạy phiên bản khác"
            )
        if not status.get("ok"):
            raise KaggleError(f"Analyzer trên Kaggle báo lỗi: {status.get('error')}")
        def opt(name: str) -> Optional[bytes]:
            p = folder / name
            return p.read_bytes() if p.is_file() else None

        if job.kind == "omr":
            # Runner ghi mỗi trang một file pages/page-NN.musicxml (trang không đọc được thì không có file)
            page_files = sorted((folder / "pages").glob("page-*.musicxml"))
            if not page_files:
                raise KaggleError("Không đọc được trang sheet nào")
            try:
                song_bytes, xml_bytes = omr.song_json_from_pages(
                    [f.read_bytes() for f in page_files],
                    title=job.title,
                    artist=job.artist,
                    key_fifths=int((job.timings or {}).get("keyFifths") or 0),
                )
            except ScoreImportError as e:
                raise KaggleError(f"Kết quả đọc ảnh không dựng được bài: {e}") from e
            midi_bytes = None
            failed = [str(pg.get("page")) for pg in status.get("pages") or [] if isinstance(pg, dict) and not pg.get("ok")]
            done_message = f"Đọc xong, bỏ qua trang không đọc được: {', '.join(failed)}" if failed else "Đọc xong"
        else:
            done_message = "Phân tích xong"
            song_path = folder / "song.json"
            if not song_path.is_file():
                raise KaggleError("Output kernel thiếu song.json")
            song_bytes, xml_bytes, midi_bytes = song_path.read_bytes(), opt("song.musicxml"), opt("song.mid")

        with Session(ctx.engine) as session:
            db_job = session.get(Job, job.id)
            if db_job is None:
                raise KaggleError("Job đã bị xóa")
            try:
                complete_job_with_song(
                    session,
                    ctx.storage,
                    db_job,
                    song_bytes,
                    midi=midi_bytes,
                    musicxml=xml_bytes,
                    analysis_log=opt("analysis_log.json"),
                    extra_timings={"downloadSec": round(self.clock() - t0, 3), "kaggle": status.get("timings")},
                    delete_input=self.settings.delete_job_input_on_success,
                    message=done_message,
                )
            except ValidationError as e:
                raise KaggleError(f"song.json không đúng schema: {str(e)[:500]}") from e
        shutil.rmtree(self.settings.work_dir / job.id, ignore_errors=True)


def make_dispatcher(settings: Settings) -> Dispatcher:
    return KaggleDispatcher(settings) if settings.kaggle_enabled else ManualDispatcher()


class JobWorker:
    """Worker nền trong tiến trình (1 thread): xử lý job TUẦN TỰ vì một kernel Kaggle chỉ chạy
    một phiên bản tại một thời điểm. Khi khởi động, job dở dang (uploading/running/downloading)
    được ưu tiên xử lý tiếp."""

    def __init__(self, ctx: JobContext, dispatcher: Dispatcher) -> None:
        self.ctx = ctx
        self.dispatcher = dispatcher
        self._wake = threading.Event()
        self._thread: Optional[threading.Thread] = None
        # Cho /api/health: lần cuối vòng lặp chạy xong một lượt, và lỗi gần nhất (nếu có).
        self.last_tick: Optional[float] = None
        self.last_error: Optional[str] = None

    def recover_on_start(self) -> None:
        """Job đang dở của dispatcher khác (đổi cấu hình) -> đánh dấu thất bại."""
        with Session(self.ctx.engine) as s:
            jobs = s.exec(select(Job).where(Job.status.in_(ACTIVE_STATUSES))).all()  # type: ignore[attr-defined]
            for job in jobs:
                if job.dispatcher != self.dispatcher.name:
                    job.status = "failed"
                    job.error = f"Job đang chạy bằng dispatcher '{job.dispatcher}' nhưng server đã đổi cấu hình"
                    job.finished_at = utcnow()
                    job.updated_at = utcnow()
                    s.add(job)
            s.commit()

    def next_job_id(self) -> Optional[str]:
        with Session(self.ctx.engine) as s:
            active = s.exec(
                select(Job)
                .where(Job.status.in_(ACTIVE_STATUSES), Job.dispatcher == self.dispatcher.name)  # type: ignore[attr-defined]
                .order_by(Job.created_at)
            ).first()
            if active is not None:
                return active.id
            queued = s.exec(select(Job).where(Job.status == "queued").order_by(Job.created_at)).first()
            return queued.id if queued is not None else None

    def run_once(self) -> bool:
        job_id = self.next_job_id()
        if job_id is None:
            return False
        try:
            self.dispatcher.run(job_id, self.ctx)
        except Exception as e:  # lỗi ngoài dự kiến: không để worker chết
            self.ctx.fail(job_id, f"Lỗi nội bộ worker: {type(e).__name__}: {e}")
            if self.ctx.settings.delete_job_input_on_failure:
                try:
                    delete_job_input(self.ctx.storage, self.ctx.load(job_id))
                except Exception:  # CSDL hoặc kho file lỗi: lần dọn sau không có, nhưng không được làm chết worker
                    logger.exception("Không xóa được file gốc của job hỏng %s", job_id)
        return True

    def notify(self) -> None:
        self._wake.set()

    def start(self) -> None:
        if not self.dispatcher.automatic or self._thread is not None:
            return
        self._thread = threading.Thread(target=self._loop, name="pianoai-job-worker", daemon=True)
        self._thread.start()

    def stop(self, timeout: float = 10.0) -> None:
        self.ctx.stop_event.set()
        self._wake.set()
        if self._thread is not None:
            self._thread.join(timeout)
            self._thread = None

    @property
    def running(self) -> bool:
        return self._thread is not None and self._thread.is_alive()

    def _loop(self) -> None:
        # Mọi lỗi (thường là CSDL: Supabase pooler từng đứt giữa truy vấn "SSL error: unexpected eof") phải bị bắt ở đây.
        # Trước 2026-09-21 `next_job_id()` và `ctx.fail()` nằm ngoài try: một lần đứt kết nối là luồng chết im lặng, mọi
        # job sau đó nằm "đang chờ" mãi mà /api/health vẫn báo ok. Job dở dang giữ nguyên trạng thái nên lượt sau chạy tiếp.
        while not self.ctx.stop_event.is_set():
            try:
                busy = self.run_once()
                self.last_tick = time.monotonic()
                self.last_error = None
            except Exception as e:
                self.last_error = f"{type(e).__name__}: {e}"[:300]
                logger.exception("Worker job gặp lỗi, thử lại sau %.0f giây", self.ctx.settings.worker_idle_sec)
                if self.ctx.wait(self.ctx.settings.worker_idle_sec):
                    return
                continue
            if busy:
                continue
            self._wake.wait(self.ctx.settings.worker_idle_sec)
            self._wake.clear()
