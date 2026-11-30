"""KaggleDispatcher với subprocess giả lập - KHÔNG gọi kaggle thật."""

from __future__ import annotations

import json
import subprocess
import threading
from pathlib import Path

import pytest
from sqlmodel import Session

from app.config import Settings
from app.db import init_db, make_engine
from app.models import Job, SongRecord, User
from app.services import dispatcher as dispatcher_mod
from app.services.dispatcher import JobContext, JobWorker, KaggleDispatcher, default_runner, normalize_kernel_status
from app.services.storage import LocalStorage
from tests.conftest import song_payload

KERNEL = "alice/pianoai-runner"


class FakeKaggle:
    def __init__(self, tmp: Path, *, status_seq=None, output_job_id=None, create_out=None, status_ok=True,
                 omr_pages=None):
        self.calls: list[list[str]] = []
        self.status_seq = list(status_seq or ['RUNNING', 'COMPLETE'])
        self.dataset_seq = ["pending", "ready"]
        self.output_job_id = output_job_id
        self.create_out = create_out
        self.status_ok = status_ok
        self.seen_job_json = None
        self.seen_kernel_meta = None
        self.omr_pages = omr_pages  # {số trang: bytes MusicXML hoặc None nếu trang đó lỗi}
        self.deleted: list[str] = []
        self.delete_fails = False
        # Số lần đầu tiên `kernels status` trả lỗi (mô phỏng mạng chập chờn / Kaggle 5xx).
        self.status_errors = 0

    def __call__(self, args, timeout):
        assert isinstance(args, list) and all(isinstance(a, str) for a in args)
        self.calls.append(args)
        sub = args[1:3]
        out = ""
        if sub == ["datasets", "create"]:
            folder = Path(args[args.index("-p") + 1])
            self.seen_job_json = json.loads((folder / "job.json").read_text(encoding="utf-8"))
            self.seen_dataset_meta = json.loads((folder / "dataset-metadata.json").read_text(encoding="utf-8"))
            assert (folder / self.seen_job_json["inputFile"]).is_file()
            # Máy chủ Kaggle thật (thử 2026-11-27, CLI 2.2.4) nhận "other", "unknown", "CC0-1.0" nhưng TỪ CHỐI
            # "copyright-authors" dù docs/datasets_metadata.md vẫn liệt kê -> giả lập đúng câu lỗi thật.
            lic = [x.get("name") for x in self.seen_dataset_meta.get("licenses", [])]
            if lic != ["other"] and lic != ["unknown"] and lic != ["CC0-1.0"]:
                out = "Dataset creation error: Please select a valid license"
            else:
                out = self.create_out or "Your private Dataset is being created. Please check progress at https://www.kaggle.com/x"
        elif sub == ["datasets", "status"]:
            out = self.dataset_seq.pop(0) + "\n"
        elif sub == ["kernels", "push"]:
            folder = Path(args[args.index("-p") + 1])
            self.seen_kernel_meta = json.loads((folder / "kernel-metadata.json").read_text(encoding="utf-8"))
            assert (folder / "runner.py").read_text() == "print('runner')\n"
            out = "Kernel version 3 successfully pushed.  Please check progress at https://www.kaggle.com/code/x\n"
        elif sub == ["datasets", "delete"]:
            assert args[3] == "-y"
            if self.delete_fails:
                return subprocess.CompletedProcess(args, 1, stdout="", stderr="403 Forbidden")
            self.deleted.append(args[4])
            out = "Dataset deleted\n"
        elif sub == ["kernels", "status"] and self.status_errors > 0:
            self.status_errors -= 1
            return subprocess.CompletedProcess(args, 1, stdout="", stderr="503 Service Unavailable")
        elif sub == ["kernels", "status"]:
            st = self.status_seq.pop(0)
            out = f'{KERNEL} has status "KernelWorkerStatus.{st}"\n'
            if st == "ERROR":
                out += 'Failure message: "CUDA out of memory"\n'
        elif sub == ["kernels", "output"]:
            dest = Path(args[args.index("-p") + 1]) / "output"
            dest.mkdir(parents=True, exist_ok=True)
            job_id = self.output_job_id or self.seen_job_json["jobId"]
            st = {"ok": self.status_ok, "jobId": job_id, "error": None if self.status_ok else "demucs failed",
                  "timings": {"totalSec": 100.0}}
            if self.omr_pages is not None:
                (dest / "pages").mkdir()
                st["pages"] = [{"page": n, "ok": xml is not None} for n, xml in self.omr_pages.items()]
                for n, xml in self.omr_pages.items():
                    if xml is not None:
                        (dest / "pages" / f"page-{n:02d}.musicxml").write_bytes(xml)
            else:
                (dest / "song.json").write_text(json.dumps(song_payload(source="audio")))
                (dest / "song.mid").write_bytes(b"MThd-kaggle")
            (dest / "status.json").write_text(json.dumps(st))
            out = "Output file downloaded to ...\n"
        else:
            raise AssertionError(f"lệnh không mong đợi: {args}")
        return subprocess.CompletedProcess(args, 0, stdout=out, stderr="")


@pytest.fixture
def env(tmp_path):
    runner_py = tmp_path / "runner.py"
    runner_py.write_text("print('runner')\n")
    settings = Settings(
        _env_file=None, data_dir=tmp_path / "data", worker_enabled=False,
        kaggle_username="alice", kaggle_kernel_slug="pianoai-runner", kaggle_code_dataset="pianoai-code",
        kaggle_runner_path=runner_py, kaggle_poll_interval_sec=0.0,
    )
    engine = make_engine(settings)
    init_db(engine)
    storage = LocalStorage(settings.files_dir)
    with Session(engine) as s:
        user = User(email="u@example.com", password_hash="x")
        s.add(user)
        s.commit()
        s.refresh(user)
        job = Job(owner_id=user.id, title="Bài audio", artist=None, input_key="jobs/j/input.mp3", input_ext="mp3",
                  dispatcher="kaggle")
        s.add(job)
        s.commit()
        s.refresh(job)
        job_id = job.id
    storage.save_bytes("jobs/j/input.mp3", b"audio")
    ctx = JobContext(engine=engine, storage=storage, settings=settings, stop_event=threading.Event())
    yield settings, ctx, job_id
    engine.dispose()


def _job(ctx, job_id) -> Job:
    return ctx.load(job_id)


def test_kaggle_happy_path(env, tmp_path):
    settings, ctx, job_id = env
    fake = FakeKaggle(tmp_path)
    worker = JobWorker(ctx, KaggleDispatcher(settings, runner=fake))
    assert worker.run_once() is True

    job = _job(ctx, job_id)
    assert job.status == "succeeded", job.error
    assert job.timings["kernelVersion"] == 3
    assert job.timings["kaggle"] == {"totalSec": 100.0}
    assert fake.seen_job_json == {"jobId": job_id, "kind": "audio", "title": "Bài audio", "artist": None,
                                  "inputFile": "input.mp3", "options": {"device": "cuda", "budgetSec": 5760}}
    slug = f"pianoai-job-{job_id[:12]}-a0"
    assert fake.seen_dataset_meta["id"] == f"alice/{slug}"
    assert 6 <= len(slug) <= 50 and 6 <= len(fake.seen_dataset_meta["title"]) <= 50
    meta = fake.seen_kernel_meta
    assert meta["id"] == KERNEL and meta["code_file"] == "runner.py"
    assert meta["kernel_type"] == "script" and meta["language"] == "python"
    assert meta["enable_gpu"] is True and meta["enable_internet"] is True
    assert meta["machine_shape"] == "NvidiaTeslaT4"
    assert meta["dataset_sources"] == ["alice/pianoai-code", f"alice/{slug}"]
    assert [c[1:3] for c in fake.calls] == [
        ["datasets", "create"], ["datasets", "status"], ["datasets", "status"],
        ["kernels", "push"], ["kernels", "status"], ["kernels", "status"], ["kernels", "output"],
        ["datasets", "delete"],
    ]
    assert all(c[0] == "kaggle" for c in fake.calls)
    # Job xong thì xóa dataset chứa audio người dùng trên Kaggle.
    assert fake.deleted == [f"alice/{slug}"]
    with Session(ctx.engine) as s:
        song = s.get(SongRecord, job.song_id)
        assert song is not None and song.job_id == job_id
    assert ctx.storage.read_bytes(song.midi_key) == b"MThd-kaggle"
    assert worker.run_once() is False  # hàng đợi rỗng


def _make_omr_job(ctx) -> str:
    with Session(ctx.engine) as s:
        job = Job(owner_id=1, kind="omr", title="Sheet chụp", input_key="jobs/o/input.zip", input_ext="zip",
                  dispatcher="kaggle")
        s.add(job)
        s.commit()
        s.refresh(job)
        job_id = job.id
    from app.services.omr import build_input_zip

    from tests.test_omr import JPEG, PNG

    ctx.storage.save_bytes("jobs/o/input.zip", build_input_zip([PNG, JPEG]))
    return job_id


def test_kaggle_omr_job_merges_pages(env, tmp_path):
    from tests.test_omr import midis_of, page_xml

    settings, ctx, audio_id = env
    ctx.update(audio_id, status="succeeded")  # chỉ chạy job ảnh sheet
    job_id = _make_omr_job(ctx)
    fake = FakeKaggle(tmp_path, omr_pages={1: page_xml([60, 62, 64, 65]), 2: None, 3: page_xml([67, 69, 71, 72])})
    worker = JobWorker(ctx, KaggleDispatcher(settings, runner=fake))
    assert worker.run_once() is True

    job = _job(ctx, job_id)
    assert job.status == "succeeded", job.error
    assert job.message == "Đọc xong, bỏ qua trang không đọc được: 2"
    # Từng trang là một file riêng trong dataset (Kaggle tự giải nén zip)
    assert fake.seen_job_json["kind"] == "omr"
    assert fake.seen_job_json["pages"] == ["page-01.png", "page-02.jpg"]
    assert fake.seen_job_json["inputFile"] == "page-01.png"
    with Session(ctx.engine) as s:
        rec = s.get(SongRecord, job.song_id)
        assert rec.data["meta"]["source"] == "omr"
        assert [n["midi"] for t in rec.data["tracks"] for n in t["notes"]] == [60, 62, 64, 65, 67, 69, 71, 72]
    assert midis_of(ctx.storage.read_bytes(rec.musicxml_key)) == [[60, 62, 64, 65, 67, 69, 71, 72]]


def test_kaggle_omr_job_without_pages_fails(env, tmp_path):
    settings, ctx, audio_id = env
    ctx.update(audio_id, status="succeeded")
    job_id = _make_omr_job(ctx)
    fake = FakeKaggle(tmp_path, omr_pages={1: None})
    JobWorker(ctx, KaggleDispatcher(settings, runner=fake)).run_once()
    job = _job(ctx, job_id)
    assert job.status == "failed" and "Không đọc được trang sheet nào" in job.error


def test_kaggle_kernel_error(env, tmp_path):
    settings, ctx, job_id = env
    fake = FakeKaggle(tmp_path, status_seq=["QUEUED", "ERROR"])
    JobWorker(ctx, KaggleDispatcher(settings, runner=fake)).run_once()
    job = _job(ctx, job_id)
    assert job.status == "failed"
    assert "ERROR" in job.error and "CUDA out of memory" in job.error


def test_kaggle_output_of_other_job(env, tmp_path):
    settings, ctx, job_id = env
    fake = FakeKaggle(tmp_path, output_job_id="another-job")
    JobWorker(ctx, KaggleDispatcher(settings, runner=fake)).run_once()
    job = _job(ctx, job_id)
    assert job.status == "failed" and "job khác" in job.error


def test_kaggle_analyzer_reported_failure(env, tmp_path):
    settings, ctx, job_id = env
    fake = FakeKaggle(tmp_path, status_ok=False)
    JobWorker(ctx, KaggleDispatcher(settings, runner=fake)).run_once()
    job = _job(ctx, job_id)
    assert job.status == "failed" and "demucs failed" in job.error


def test_kaggle_dataset_create_error_with_exit_zero(env, tmp_path):
    settings, ctx, job_id = env
    fake = FakeKaggle(tmp_path, create_out="Dataset creation error: slug already in use")
    JobWorker(ctx, KaggleDispatcher(settings, runner=fake)).run_once()
    job = _job(ctx, job_id)
    assert job.status == "failed" and "slug already in use" in job.error
    assert [c[1:3] for c in fake.calls] == [["datasets", "create"]]


def test_kaggle_nonzero_exit(env, tmp_path):
    settings, ctx, job_id = env

    def runner(args, timeout):
        return subprocess.CompletedProcess(args, 1, stdout="", stderr="401 Unauthorized")

    JobWorker(ctx, KaggleDispatcher(settings, runner=runner)).run_once()
    job = _job(ctx, job_id)
    assert job.status == "failed" and "401 Unauthorized" in job.error


def test_recover_running_job(env, tmp_path):
    """Server khởi động lại khi job đang chạy: không upload lại, chỉ poll + tải output."""
    settings, ctx, job_id = env
    fake = FakeKaggle(tmp_path, status_seq=["RUNNING", "COMPLETE"])
    fake.seen_job_json = {"jobId": job_id}
    ctx.update(job_id, status="running", timings_merge={"pushedAt": 1e18})  # tránh timeout
    disp = KaggleDispatcher(settings, runner=fake, clock=lambda: 1e18 + 5)
    JobWorker(ctx, disp).run_once()
    assert _job(ctx, job_id).status == "succeeded"
    assert [c[1:3] for c in fake.calls] == [["kernels", "status"], ["kernels", "status"], ["kernels", "output"]]


def test_recover_uploading_uses_new_attempt(env, tmp_path):
    settings, ctx, job_id = env
    fake = FakeKaggle(tmp_path)
    ctx.update(job_id, status="uploading", attempt=0)
    JobWorker(ctx, KaggleDispatcher(settings, runner=fake)).run_once()
    job = _job(ctx, job_id)
    assert job.status == "succeeded" and job.attempt == 1
    assert fake.seen_dataset_meta["id"].endswith("-a1")


def test_stop_keeps_state(env, tmp_path):
    settings, ctx, job_id = env
    fake = FakeKaggle(tmp_path, status_seq=["RUNNING"] * 5)
    ctx.stop_event.set()  # wait() trả True ngay -> dispatcher dừng, giữ trạng thái
    JobWorker(ctx, KaggleDispatcher(settings, runner=fake)).run_once()
    assert _job(ctx, job_id).status == "uploading" or _job(ctx, job_id).status == "running"


def test_recover_on_start_fails_jobs_of_other_dispatcher(env):
    settings, ctx, job_id = env
    ctx.update(job_id, status="running")
    worker = JobWorker(ctx, dispatcher_mod.ManualDispatcher())
    worker.recover_on_start()
    assert _job(ctx, job_id).status == "failed"


def test_normalize_status():
    assert normalize_kernel_status("KernelWorkerStatus.COMPLETE") == "COMPLETE"
    assert normalize_kernel_status("running") == "RUNNING"


def test_default_runner_uses_arg_list_without_shell(monkeypatch):
    seen = {}

    def fake_run(args, **kwargs):
        seen["args"] = args
        seen["kwargs"] = kwargs
        return subprocess.CompletedProcess(args, 0, stdout="ok", stderr="")

    monkeypatch.setattr(dispatcher_mod.subprocess, "run", fake_run)
    default_runner(["kaggle", "kernels", "status", KERNEL], 5)
    assert seen["args"] == ["kaggle", "kernels", "status", KERNEL]
    assert "shell" not in seen["kwargs"]
    assert seen["kwargs"]["timeout"] == 5


def test_worker_khong_chet_khi_csdl_loi_giua_chung(env, tmp_path):
    """Một lần đứt kết nối CSDL không được giết luồng worker (trước đây job sau đó kẹt 'đang chờ' mãi)."""
    import time as _time

    settings, ctx, job_id = env
    fast = JobContext(
        engine=ctx.engine,
        storage=ctx.storage,
        settings=settings.model_copy(update={"worker_idle_sec": 0.05}),
        stop_event=threading.Event(),
    )
    worker = JobWorker(fast, KaggleDispatcher(settings, runner=FakeKaggle(tmp_path)))
    real_next = worker.next_job_id
    calls = {"n": 0}

    def flaky():
        calls["n"] += 1
        if calls["n"] == 1:
            raise RuntimeError("SSL error: unexpected eof")
        return real_next()

    worker.next_job_id = flaky  # type: ignore[method-assign]
    worker.start()
    try:
        deadline = _time.monotonic() + 20
        # Job ghi "succeeded" vào CSDL TRƯỚC khi vòng worker xóa last_error -> chờ cả hai, đọc ngay là tranh chấp.
        while _time.monotonic() < deadline and (_job(fast, job_id).status != "succeeded" or worker.last_error is not None):
            _time.sleep(0.05)
        assert worker.running
        assert _job(fast, job_id).status == "succeeded"
        assert calls["n"] >= 2
        assert worker.last_error is None
    finally:
        worker.stop()


def test_loi_tam_thoi_khi_hoi_trang_thai_khong_lam_hong_job(env, tmp_path):
    """Hai lần `kernels status` lỗi liên tiếp (dưới ngưỡng 3) rồi Kaggle trả lời bình thường: job vẫn xong."""
    settings, ctx, job_id = env
    fake = FakeKaggle(tmp_path)
    fake.status_errors = 2
    JobWorker(ctx, KaggleDispatcher(settings, runner=fake)).run_once()
    assert _job(ctx, job_id).status == "succeeded", _job(ctx, job_id).error


def test_loi_lien_tiep_toi_nguong_thi_job_hong_va_van_don_dep(env, tmp_path):
    settings, ctx, job_id = env
    fake = FakeKaggle(tmp_path)
    fake.status_errors = 3
    JobWorker(ctx, KaggleDispatcher(settings, runner=fake)).run_once()
    job = _job(ctx, job_id)
    assert job.status == "failed" and "503" in (job.error or "")
    assert fake.deleted == [job.kaggle_dataset]  # hỏng cũng xóa dataset trên Kaggle
    assert not (settings.work_dir / job_id).exists()  # và dọn bản sao file đầu vào trong work_dir


def test_xoa_dataset_loi_khong_lam_hong_job_da_xong(env, tmp_path):
    settings, ctx, job_id = env
    fake = FakeKaggle(tmp_path)
    fake.delete_fails = True
    JobWorker(ctx, KaggleDispatcher(settings, runner=fake)).run_once()
    assert _job(ctx, job_id).status == "succeeded"


def test_job_hong_xoa_file_goc_va_dataset_khong_khai_cc0(env, tmp_path):
    """Điều khoản hứa xóa file gốc sau khi xử lý: trước 2026-10-05 job hỏng giữ file mãi, và dataset khai CC0."""
    settings, ctx, job_id = env
    fake = FakeKaggle(tmp_path, status_seq=["QUEUED", "ERROR"])
    assert ctx.storage.local_path("jobs/j/input.mp3").is_file()
    JobWorker(ctx, KaggleDispatcher(settings, runner=fake)).run_once()
    assert _job(ctx, job_id).status == "failed"
    assert not ctx.storage.local_path("jobs/j/input.mp3").exists()
    assert fake.seen_dataset_meta["licenses"] == [{"name": "other"}]


def test_job_hong_giu_file_goc_khi_tat_cau_hinh(env, tmp_path):
    settings, ctx, job_id = env
    settings = settings.model_copy(update={"delete_job_input_on_failure": False})
    ctx.settings = settings
    JobWorker(ctx, KaggleDispatcher(settings, runner=FakeKaggle(tmp_path, status_seq=["QUEUED", "ERROR"]))).run_once()
    assert ctx.storage.local_path("jobs/j/input.mp3").is_file()


def test_loi_noi_bo_worker_cung_xoa_file_goc(env, tmp_path):
    settings, ctx, job_id = env

    class Boom(KaggleDispatcher):
        def run(self, job_id, ctx):
            raise RuntimeError("bất ngờ")

    JobWorker(ctx, Boom(settings, runner=FakeKaggle(tmp_path))).run_once()
    assert _job(ctx, job_id).status == "failed"
    assert not ctx.storage.local_path("jobs/j/input.mp3").exists()
