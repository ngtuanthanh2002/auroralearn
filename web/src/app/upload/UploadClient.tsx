"use client";

import { AudioLines, Check, ChevronLeft, ChevronRight, ClipboardPaste, Crown, FileMusic, ImagePlus, Music, ScanLine, ShieldCheck, Upload, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { useAuth } from "@/lib/api/auth";
import { apiFetch } from "@/lib/api/client";
import { getBillingMe, UNLIMITED, type BillingMe } from "@/lib/api/billing";
import { errorMessage, toast } from "@/lib/state/toastStore";
import { addSheetFiles, moveSheetPage } from "@/lib/sheet/sheetPages";
import type { Song } from "@/lib/song/types";
import { PageHero } from "@/components/layout/PageHero";
import { PAGE_HERO } from "@/lib/pageHeroes";
import { SignInRequired } from "@/components/layout/SignInRequired";

/** Theo server/app/services/jobs.py: job_to_dict. */
interface Job {
  id: string;
  /** "audio": phân tích file âm thanh, "omr": đọc ảnh sheet. */
  kind?: "audio" | "omr";
  title: string;
  artist: string | null;
  status: "queued" | "uploading" | "running" | "downloading" | "succeeded" | "failed";
  message: string | null;
  error: string | null;
  timings: Record<string, unknown>;
  songId: string | null;
  dispatcher: string;
  inputDurationSec: number | null;
  createdAt: string | null;
  updatedAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
}

const STEPS: { id: Job["status"]; label: string }[] = [
  { id: "queued", label: "Xếp hàng" },
  { id: "uploading", label: "Gửi đi" },
  { id: "running", label: "AI phân tích" },
  { id: "downloading", label: "Nhận kết quả" },
  { id: "succeeded", label: "Xong" },
];

/**
 * Lời báo cho người dùng theo từng bước. Máy chủ gửi kèm `message` mang chi tiết kỹ thuật ("Đang tải audio lên Kaggle",
 * "Đang chờ Kaggle xử lý dataset"...) - khách thấy chữ này và báo là lỗi (19.09.26), nên chỉ admin mới xem nguyên văn.
 * Không ghi thời gian chờ cụ thể: chỉ đo được một lần với đoạn nhạc 6 giây (215 giây), bài dài chưa đo.
 */
const STATUS_TEXT: Record<Job["status"], string> = {
  queued: "Đang chờ tới lượt phân tích.",
  uploading: "Đang gửi bản nhạc đi phân tích.",
  running: "AI đang nghe và chép nốt. Bước này có thể mất vài phút, bạn có thể rời trang và quay lại sau.",
  downloading: "Đang nhận kết quả và dựng bản phối.",
  succeeded: "Phân tích xong. Bấm Học để luyện hoặc Sửa để chỉnh nốt.",
  failed: "Phân tích không thành công.",
};

/** Lời báo riêng cho job đọc ảnh sheet (bước nào không có thì dùng STATUS_TEXT). */
const OMR_STATUS_TEXT: Partial<Record<Job["status"], string>> = {
  uploading: "Đang gửi ảnh sheet đi đọc.",
  running: "Đang đọc nốt trên ảnh. Bước này có thể mất vài phút, bạn có thể rời trang và quay lại sau.",
  downloading: "Đang ghép các trang và dựng bản phối.",
  succeeded: "Đọc xong. Hãy mở Sửa để so với bản gốc: máy đọc ảnh có thể sai hoặc sót nốt.",
  failed: "Không đọc được ảnh.",
};

const SCORE_ACCEPT = ".mid,.midi,.musicxml,.xml,.mxl,.json";
const AUDIO_ACCEPT = ".mp3,.wav,.flac,.ogg,.m4a";
/** Chu kỳ hỏi trạng thái job (ms) - giá trị khởi điểm. */
const POLL_MS = 5000;
/** Khớp giới hạn của server (MAX_SCORE_UPLOAD_MB, MAX_AUDIO_UPLOAD_MB): chặn ngay ở máy để khỏi tải lên rồi mới báo lỗi. */
const MAX_SCORE_MB = 10;
const MAX_AUDIO_MB = 50;
/** Khớp MAX_OMR_PAGES, MAX_OMR_IMAGE_MB của server. */
const MAX_SHEET_PAGES = 10;
const MAX_SHEET_MB = 15;
const SHEET_TYPES = ["image/png", "image/jpeg", "image/webp"];
/**
 * Bộ khóa người dùng khai khi nhập ảnh sheet (số dấu hóa, dương = thăng, âm = giáng). Máy đọc ảnh (oemer) hay bỏ sót
 * bộ khóa: sheet Rê trưởng của khách gửi ngày 2026-09-20 ra 0 dấu thăng nên mọi nốt Fa và Đô bị thấp nửa cung.
 */
const KEY_SIGNATURES: { fifths: number; label: string }[] = [
  { fifths: 0, label: "Không có dấu hóa - Đô trưởng / La thứ" },
  { fifths: 1, label: "1 dấu thăng (Fa#) - Sol trưởng / Mi thứ" },
  { fifths: 2, label: "2 dấu thăng (Fa#, Đô#) - Rê trưởng / Si thứ" },
  { fifths: 3, label: "3 dấu thăng (Fa#, Đô#, Sol#) - La trưởng / Fa# thứ" },
  { fifths: 4, label: "4 dấu thăng - Mi trưởng / Đô# thứ" },
  { fifths: 5, label: "5 dấu thăng - Si trưởng / Sol# thứ" },
  { fifths: 6, label: "6 dấu thăng - Fa# trưởng / Rê# thứ" },
  { fifths: 7, label: "7 dấu thăng - Đô# trưởng / La# thứ" },
  { fifths: -1, label: "1 dấu giáng (Si b) - Fa trưởng / Rê thứ" },
  { fifths: -2, label: "2 dấu giáng (Si b, Mi b) - Si b trưởng / Sol thứ" },
  { fifths: -3, label: "3 dấu giáng - Mi b trưởng / Đô thứ" },
  { fifths: -4, label: "4 dấu giáng - La b trưởng / Fa thứ" },
  { fifths: -5, label: "5 dấu giáng - Rê b trưởng / Si b thứ" },
  { fifths: -6, label: "6 dấu giáng - Sol b trưởng / Mi b thứ" },
  { fifths: -7, label: "7 dấu giáng - Đô b trưởng / La b thứ" },
];
const JOB_DONE: Job["status"][] = ["succeeded", "failed"];

function sizeError(file: File, maxMb: number): string | null {
  const mb = file.size / (1024 * 1024);
  return mb > maxMb ? `File ${file.name} nặng ${mb.toFixed(1)} MB, vượt giới hạn ${maxMb} MB.` : null;
}

export default function UploadClient() {
  const { user } = useAuth();

  if (!user) {
    return <SignInRequired title="Thêm bài hát" subtitle="Nhập file MIDI, MusicXML, bản thu hoặc ảnh sheet để luyện tập." reason="Đăng nhập để tải bài lên, theo dõi máy đọc bài và lưu bài vào thư viện riêng của bạn." next="/upload" />;
  }

  return <UploadBody isAdmin={user.isAdmin} />;
}

function UploadBody({ isAdmin }: { isAdmin: boolean }) {
  const { jobs, pollError, refresh, add } = useJobs();
  return (
    <>
    <PageHero
      {...PAGE_HERO.upload}
    />
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-5 py-8">
      {/* Khách yêu cầu 2026-10-05: người tự sáng tác lo Aurora lấy bài của họ để khai thác. Mỗi câu ở đây phải khớp
          mục "Quyền của bạn đối với bài tải lên" trong /dieu-khoan và khớp cách hệ thống đang chạy thật. */}
      <aside className="flex items-start gap-3 rounded-2xl border border-line bg-surface-2/60 px-4 py-3 text-sm text-ink" data-testid="ownership-note">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden />
        <p>
          <strong>Bài bạn tải lên vẫn thuộc về bạn.</strong> Aurora không bán, không cho bên khác sử dụng, không dùng để huấn
          luyện AI và không dùng vào quảng cáo khi chưa được bạn đồng ý bằng văn bản. Bài mặc định riêng tư, bạn xóa được bất
          cứ lúc nào.{" "}
          <Link href="/dieu-khoan#quyen-cua-ban" target="_blank" className="font-semibold text-brand underline">
            Xem chi tiết
          </Link>
        </p>
      </aside>
      {/*
        Hai thẻ nhập bài dùng SUBGRID 6 hàng chung (tiêu đề, ô thả file, tên bài, lựa chọn riêng, cam kết quyền, nút)
        nên từng phần thẳng hàng nhau dù phần mô tả dài ngắn khác nhau (user yêu cầu 2026-09-20).
      */}
      <UploadQuota refreshKey={jobs.length} />
      <div className="grid gap-6 lg:grid-cols-2">
        <ScoreImport />
        <SheetImageImport onCreated={add} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <AudioAnalyze onCreated={add} />
        <section className="card flex flex-col gap-3 p-6" aria-labelledby="jobs-title">
          <h2 id="jobs-title" className="font-display text-xl text-ink">Yêu cầu của bạn</h2>
          {pollError && (
            <p className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-700">
              Chưa cập nhật được trạng thái: {pollError}
            </p>
          )}
          {jobs.length === 0 && <p className="text-xs text-ink-muted">Chưa có yêu cầu đọc ảnh hay phân tích âm thanh nào.</p>}
          {jobs.map((job) => (
            <JobCard key={job.id} job={job} isAdmin={isAdmin} onChanged={refresh} />
          ))}
        </section>
      </div>
    </div>
    </>
  );
}

/**
 * Lượt tải bài còn lại (khách 2026-11-19 cần con số giới hạn hiện trên web). Hỏi lại mỗi khi có thêm yêu cầu phân tích.
 * Lượt chỉ bị trừ hẳn khi job thành công; job hỏng trả lại lượt.
 */
function UploadQuota({ refreshKey }: { refreshKey: number }) {
  const [me, setMe] = useState<BillingMe | null>(null);
  useEffect(() => {
    let alive = true;
    getBillingMe()
      .then((m) => alive && setMe(m))
      .catch(() => alive && setMe(null));
    return () => {
      alive = false;
    };
  }, [refreshKey]);
  if (!me || !me.usage.uploadSources) return null;
  const left = me.usage.uploadsRemaining;
  const student = me.entitlement.org?.role === "student" && me.usage.uploadSources.length === 0;
  return (
    <p
      className={`rounded-2xl border px-4 py-3 text-sm ${left === 0 ? "border-amber-300 bg-amber-50 text-amber-800" : "border-line bg-white text-ink"}`}
      data-testid="upload-quota"
    >
      {left === UNLIMITED ? (
        "Lượt phân tích bằng AI: không giới hạn."
      ) : left > 0 ? (
        <>
          Còn <strong>{left}</strong> lượt phân tích bằng AI (file âm thanh hoặc ảnh sheet).
        </>
      ) : student ? (
        "Gói Education chỉ cho giáo viên tải bài; bạn luyện các bài giáo viên giao."
      ) : me.usage.uploadSources.length === 0 ? (
        "Gói Free luyện tập với bài có sẵn trong thư viện, chưa có lượt phân tích bằng AI."
      ) : (
        "Bạn đã dùng hết lượt phân tích bằng AI của gói hiện tại."
      )}{" "}
      Nhập file MIDI hoặc MusicXML không tốn lượt.{" "}
      {left === 0 && !student && (
        <Link href="/pricing" className="font-semibold text-brand underline">
          Xem gói Premium và Pay-per-song
        </Link>
      )}
    </p>
  );
}

/** Danh sách job của người dùng (âm thanh và ảnh sheet); chỉ hỏi lại máy chủ khi còn job chưa xong. */
function useJobs() {
  /** Lỗi khi hỏi trạng thái job: để riêng, không đè lên lỗi của nút gửi. */
  const [pollError, setPollError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);

  /** Trạng thái lần hỏi trước, để chỉ báo MỘT lần khi một job vừa xong hoặc vừa hỏng. */
  const truocDo = useRef<Map<string, Job["status"]>>(new Map());

  const refresh = useCallback(async () => {
    try {
      const moi = await apiFetch<Job[]>("/jobs");
      const cu = truocDo.current;
      // Lần đầu vào trang thì không báo lại các job đã xong từ trước.
      if (cu.size > 0) {
        for (const job of moi) {
          const truoc = cu.get(job.id);
          if (truoc === job.status || !JOB_DONE.includes(job.status)) continue;
          if (job.status === "succeeded") toast.success(`Xong bài "${job.title}". Mở Thư viện bài để học.`);
          else toast.error(`Không xử lý được "${job.title}": ${job.error || "lỗi không rõ"}`);
        }
      }
      truocDo.current = new Map(moi.map((j) => [j.id, j.status]));
      setJobs(moi);
      setPollError(null);
    } catch (e) {
      setPollError(errorMessage(e));
    }
  }, []);

  // Chỉ hỏi lại khi còn job đang chạy; mọi job đã xong thì dừng (trước đây hỏi mãi 5 giây một lần).
  const coJobDangChay = jobs.some((j) => !JOB_DONE.includes(j.status));
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      if (alive) await refresh();
    };
    void tick();
    if (!coJobDangChay) return () => {
      alive = false;
    };
    const id = setInterval(tick, POLL_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [refresh, coJobDangChay]);

  const add = useCallback((job: Job) => setJobs((prev) => [job, ...prev.filter((j) => j.id !== job.id)]), []);
  return { jobs, pollError, refresh, add };
}

function DropZone({ accept, file, onFile, hint }: { accept: string; file: File | null; onFile: (f: File | null) => void; hint: string }) {
  const [over, setOver] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) onFile(f);
  };
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      onClick={() => inputRef.current?.click()}
      className={`flex h-full min-h-36 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-8 text-center transition ${
        over ? "border-brand bg-brand/10" : "border-line hover:border-line-strong"
      }`}
    >
      <input ref={inputRef} type="file" accept={accept} className="hidden" onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
      {file ? <FileMusic className="size-8 text-brand" aria-hidden /> : <Upload className="size-8 text-ink-muted" aria-hidden />}
      <p className="mt-2 text-sm font-semibold">{file ? file.name : "Kéo thả hoặc bấm để chọn file"}</p>
      <p className="mt-1 text-xs text-ink-muted">{file ? `${(file.size / 1024 / 1024).toFixed(2)} MB` : hint}</p>
    </div>
  );
}

/**
 * Ô cam kết quyền sử dụng (khách yêu cầu 2026-09-19 vì lo bản quyền). Máy chủ từ chối mọi lần tải lên không có cam kết
 * (`rightsConfirmed`) và lưu lại thời điểm cam kết.
 */
function RightsConfirm({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-start gap-2 rounded-xl border border-line bg-surface-2/60 px-3 py-2.5 text-xs leading-5 text-ink">
      <input type="checkbox" className="mt-0.5" checked={checked} onChange={(e) => onChange(e.target.checked)} data-testid="rights-confirm" />
      <span>
        Tôi xác nhận có quyền sử dụng bản nhạc này (do tôi sáng tác hoặc sở hữu, đã hết thời hạn bảo hộ, hoặc được chủ sở hữu cho phép),
        chỉ dùng để tự học, và đồng ý{" "}
        <Link href="/dieu-khoan" target="_blank" className="font-semibold text-brand underline">
          Điều khoản sử dụng
        </Link>
        .
      </span>
    </label>
  );
}

function TextField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-ink-muted">{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} className="rounded-xl border border-line bg-surface-2 px-3 py-2 outline-none focus:border-brand/50" />
    </label>
  );
}

/**
 * Hai thẻ nhập bài chia đúng 6 hàng: tiêu đề, ô thả file, tên bài và tác giả, lựa chọn riêng của từng kiểu nhập,
 * cam kết quyền, nút gửi. `grid-rows-subgrid` khiến các hàng cùng số thứ tự nằm đúng một độ cao ở cả hai thẻ.
 */
const IMPORT_CARD = "card row-span-6 grid grid-rows-subgrid gap-4 rounded-3xl p-6";
const CARD_HEAD = "self-start";

function ScoreImport() {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [rights, setRights] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [song, setSong] = useState<Song | null>(null);
  /** Đã gửi đề nghị công khai cùng lần nhập này (để báo "chờ duyệt"). */
  const [requested, setRequested] = useState(false);

  const submit = async () => {
    if (!file || !rights) return;
    const tooBig = sizeError(file, MAX_SCORE_MB);
    if (tooBig) {
      setError(tooBig);
      return;
    }
    setBusy(true);
    setError(null);
    setSong(null);
    setRequested(isPublic);
    try {
      if (file.name.toLowerCase().endsWith(".json")) {
        // File bài do editor xuất ra (bài mẫu): đưa ngược lên server thành bài của mình.
        const raw = JSON.parse(await file.text()) as Song;
        const meta = { ...raw.meta, title: title.trim() || raw.meta.title, artist: artist.trim() || raw.meta.artist, source: "midi" as const };
        const created = await apiFetch<Song>(`/songs?isPublic=${isPublic}&rightsConfirmed=true`, {
          method: "POST",
          body: JSON.stringify({ ...raw, meta }),
        });
        setSong(created);
        toast.success(`Đã nhập bài "${created.meta.title}" vào thư viện.`);
        setBusy(false);
        return;
      }
      const form = new FormData();
      form.append("file", file);
      if (title.trim()) form.append("title", title.trim());
      if (artist.trim()) form.append("artist", artist.trim());
      form.append("isPublic", String(isPublic));
      form.append("rightsConfirmed", "true");
      const imported = await apiFetch<Song>("/songs/import", { method: "POST", body: form });
      setSong(imported);
      toast.success(`Đã nhập bài "${imported.meta.title}" vào thư viện.`);
    } catch (e) {
      const msg = errorMessage(e);
      setError(msg);
      toast.error(`Không nhập được bài: ${msg}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={IMPORT_CARD}>
      <div className={CARD_HEAD}>
        <h2 className="font-display text-xl text-ink">
          <Music className="mr-2 inline-block size-5 align-[-0.2em]" aria-hidden />
          Nhập MIDI / MusicXML
        </h2>
        <p className="mt-1 text-xs text-ink-muted">Chính xác tuyệt đối, xử lý ngay trên máy chủ (không cần AI).</p>
      </div>
      <DropZone accept={SCORE_ACCEPT} file={file} onFile={setFile} hint=".mid .midi .musicxml .xml .mxl .json - tối đa 10 MB" />
      <div className="grid gap-3 self-start sm:grid-cols-2">
        <TextField label="Tên bài (tùy chọn)" value={title} onChange={setTitle} />
        <TextField label="Tác giả (tùy chọn)" value={artist} onChange={setArtist} />
      </div>
      <label className="flex items-start gap-2 self-start text-sm text-ink">
        <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} className="mt-0.5" />
        Đề nghị đưa vào thư viện chung (quản trị viên duyệt trước khi người khác thấy, bạn tắt lại được bất cứ lúc nào)
      </label>
      <RightsConfirm checked={rights} onChange={setRights} />
      <div className="flex flex-col gap-3 self-end">
      <button
        onClick={submit}
        disabled={!file || !rights || busy}
        className="rounded-full bg-mint hover:bg-mint-hover py-2.5 text-sm font-bold text-brand disabled:opacity-40"
      >
        {busy ? "Đang nhập…" : "Nhập bài"}
      </button>
      {error && <p className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      <AnimatePresence>
        {song && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-xl border border-emerald-300/30 bg-emerald-50 p-4 text-sm">
            <p className="font-semibold text-emerald-700"><Check className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
              Đã nhập “{song.meta.title}”</p>
            <p className="mt-1 text-ink">
              {Math.round(song.meta.bpm)} BPM · {song.meta.timeSignature.join("/")} · {song.meta.key ?? "-"} · {song.chords.length} hợp âm
            </p>
            {requested && <p className="mt-1 text-xs text-ink-muted">Đã gửi đề nghị công khai. Bài hiện với người khác sau khi quản trị viên duyệt.</p>}
            <div className="mt-3 flex gap-2">
              <Link href={`/learn/${encodeURIComponent(song.id)}`} className="rounded-full bg-mint px-3 py-1.5 text-xs font-bold text-brand hover:bg-mint-hover">
                Học ngay
              </Link>
              <Link href={`/editor/${encodeURIComponent(song.id)}`} className="rounded-full border border-line-strong px-3 py-1.5 text-xs">
                Kiểm tra & sửa
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      </div>
    </section>
  );
}

interface SheetPage {
  id: number;
  file: File;
  url: string;
}

/**
 * Đọc ảnh sheet: dán (Ctrl+V) ảnh chụp màn hình, kéo thả hoặc chọn nhiều ảnh; mỗi ảnh là một trang theo thứ tự hiển thị.
 * Ảnh gửi nguyên bản (không nén lại ở máy) vì chưa đo ảnh hưởng của việc thu nhỏ tới độ chính xác đọc nốt.
 */
function SheetImageImport({ onCreated }: { onCreated: (job: Job) => void }) {
  const [pages, setPages] = useState<SheetPage[]>([]);
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [keyFifths, setKeyFifths] = useState(0);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [rights, setRights] = useState(false);
  const [over, setOver] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const nextId = useRef(1);
  /** Mọi object URL đã tạo, để thu hồi khi rời trang. */
  const urls = useRef(new Set<string>());

  const addFiles = useCallback(
    (files: File[]) => {
      if (!files.length) return;
      const { accepted, errors: errs } = addSheetFiles(
        pages.map((p) => p.file),
        files,
        { allowedTypes: SHEET_TYPES, maxMb: MAX_SHEET_MB, maxPages: MAX_SHEET_PAGES },
      );
      setErrors(errs);
      const added = accepted.map((file) => {
        const url = URL.createObjectURL(file);
        urls.current.add(url);
        return { id: nextId.current++, file, url };
      });
      setPages([...pages, ...added]);
    },
    [pages],
  );

  // Dán ảnh ở bất cứ đâu trên trang; dán chữ vào ô nhập không có file ảnh nên không bị ảnh hưởng
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (!files.length) return;
      e.preventDefault();
      addFiles(files);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [addFiles]);

  useEffect(() => {
    const all = urls.current;
    return () => {
      for (const u of all) URL.revokeObjectURL(u);
      all.clear();
    };
  }, []);

  const remove = (id: number) =>
    setPages((prev) => {
      const gone = prev.find((p) => p.id === id);
      if (gone) {
        URL.revokeObjectURL(gone.url);
        urls.current.delete(gone.url);
      }
      return prev.filter((p) => p.id !== id);
    });

  const submit = async () => {
    if (!pages.length || !rights) return;
    setBusy(true);
    setErrors([]);
    const form = new FormData();
    pages.forEach((p, i) => form.append("files", p.file, p.file.name || `trang-${i + 1}.png`));
    form.append("rightsConfirmed", "true");
    form.append("keyFifths", String(keyFifths));
    if (title.trim()) form.append("title", title.trim());
    if (artist.trim()) form.append("artist", artist.trim());
    try {
      onCreated(await apiFetch<Job>("/songs/omr", { method: "POST", body: form }));
      toast.success(`Đã gửi ${pages.length} trang cho máy đọc. Trang này sẽ báo khi xong.`);
      for (const p of pages) {
        URL.revokeObjectURL(p.url);
        urls.current.delete(p.url);
      }
      setPages([]);
      setTitle("");
      setArtist("");
    } catch (e) {
      const msg = errorMessage(e);
      setErrors([msg]);
      toast.error(`Không gửi được ảnh sheet: ${msg}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={IMPORT_CARD} aria-labelledby="sheet-title">
      <div className={CARD_HEAD}>
        <h2 id="sheet-title" className="font-display text-xl text-ink">
          <ScanLine className="mr-2 inline-block size-5 align-[-0.2em]" aria-hidden />
          Nhập từ ảnh sheet
        </h2>
        <p className="mt-1 text-xs text-ink-muted">
          Dán ảnh chụp màn hình (Ctrl+V) hoặc ảnh chụp bản in, máy đọc ra nốt và dựng bài để luyện. Sheet in rõ nét cho kết quả tốt nhất; sheet viết tay chưa đọc được.
        </p>
      </div>
      {/* Ô thả ảnh và danh sách trang nằm chung MỘT hàng của subgrid để hai thẻ không lệch nhau khi đã chọn ảnh. */}
      <div className="flex flex-col gap-3">
      <div
        role="button"
        tabIndex={0}
        aria-label="Chọn ảnh sheet"
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          addFiles(Array.from(e.dataTransfer.files ?? []));
        }}
        onClick={() => inputRef.current?.click()}
        className={`flex min-h-36 flex-1 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-6 text-center transition ${
          over ? "border-brand bg-brand/10" : "border-line hover:border-line-strong"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept={SHEET_TYPES.join(",")}
          multiple
          className="hidden"
          data-testid="sheet-input"
          onChange={(e) => {
            addFiles(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <ImagePlus className="size-8 text-ink-muted" aria-hidden />
        <p className="mt-2 text-sm font-semibold">Kéo thả, bấm để chọn, hoặc dán ảnh</p>
        <p className="mt-1 inline-flex items-center gap-1 text-xs text-ink-muted">
          <ClipboardPaste className="size-3.5" aria-hidden />
          PNG, JPEG, WebP - tối đa {MAX_SHEET_PAGES} trang, mỗi ảnh {MAX_SHEET_MB} MB
        </p>
      </div>

      {pages.length > 0 && (
        <ol className="grid grid-cols-3 gap-3 sm:grid-cols-4" aria-label="Các trang sẽ đọc">
          {pages.map((p, i) => (
            <li key={p.id} className="relative overflow-hidden rounded-xl border border-line bg-white" data-testid="sheet-page">
              {/* eslint-disable-next-line @next/next/no-img-element -- ảnh xem trước từ object URL, next/image không dùng được */}
              <img src={p.url} alt={`Trang ${i + 1}`} className="aspect-3/4 w-full object-contain" />
              <span className="absolute left-1.5 top-1.5 rounded-md bg-ink/80 px-1.5 text-[11px] font-semibold text-white">{i + 1}</span>
              <button
                type="button"
                onClick={() => remove(p.id)}
                aria-label={`Bỏ trang ${i + 1}`}
                className="absolute right-1.5 top-1.5 rounded-md bg-white/90 p-0.5 text-ink hover:bg-white"
              >
                <X className="size-3.5" aria-hidden />
              </button>
              <div className="absolute inset-x-0 bottom-0 flex justify-between bg-white/90 px-1 py-0.5">
                <button
                  type="button"
                  disabled={i === 0}
                  onClick={() => setPages((prev) => moveSheetPage(prev, i, -1))}
                  aria-label={`Đưa trang ${i + 1} lên trước`}
                  className="rounded p-0.5 text-ink disabled:opacity-30"
                >
                  <ChevronLeft className="size-4" aria-hidden />
                </button>
                <button
                  type="button"
                  disabled={i === pages.length - 1}
                  onClick={() => setPages((prev) => moveSheetPage(prev, i, 1))}
                  aria-label={`Đưa trang ${i + 1} ra sau`}
                  className="rounded p-0.5 text-ink disabled:opacity-30"
                >
                  <ChevronRight className="size-4" aria-hidden />
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}
      </div>

      <div className="grid gap-3 self-start sm:grid-cols-2">
        <TextField label="Tên bài (tùy chọn)" value={title} onChange={setTitle} />
        <TextField label="Tác giả (tùy chọn)" value={artist} onChange={setArtist} />
      </div>
      <label className="flex flex-col gap-1 self-start text-sm">
        <span className="text-[11px] uppercase tracking-[0.18em] text-brass">Bộ khóa (dấu hóa đầu khuông nhạc)</span>
        <select
          value={keyFifths}
          onChange={(e) => setKeyFifths(Number(e.target.value))}
          data-testid="sheet-key"
          className="rounded-full border border-line bg-surface-2 px-3 py-2 outline-none focus:border-brand/50"
        >
          {KEY_SIGNATURES.map((k) => (
            <option key={k.fifths} value={k.fifths}>
              {k.label}
            </option>
          ))}
        </select>
        <span className="text-xs text-ink-muted">
          Đếm số dấu thăng hoặc giáng ngay sau khóa Sol ở đầu dòng nhạc. Máy đọc ảnh hay bỏ sót phần này, khai đúng thì bài mới
          phát đúng cao độ.
        </span>
      </label>
      <RightsConfirm checked={rights} onChange={setRights} />
      <div className="flex flex-col gap-3 self-end">
        <button onClick={submit} disabled={!pages.length || !rights || busy} className="rounded-full bg-mint hover:bg-mint-hover py-2.5 text-sm font-bold text-brand disabled:opacity-40">
          {busy ? "Đang tải lên…" : pages.length > 1 ? `Đọc ${pages.length} trang` : "Đọc ảnh"}
        </button>
        {errors.map((err) => (
          <p key={err} className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {err}
          </p>
        ))}
      </div>
    </section>
  );
}

function AudioAnalyze({ onCreated }: { onCreated: (job: Job) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rights, setRights] = useState(false);

  const submit = async () => {
    if (!file || !rights) return;
    const tooBig = sizeError(file, MAX_AUDIO_MB);
    if (tooBig) {
      setError(tooBig);
      return;
    }
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.append("file", file);
    form.append("rightsConfirmed", "true");
    if (title.trim()) form.append("title", title.trim());
    if (artist.trim()) form.append("artist", artist.trim());
    try {
      const job = await apiFetch<Job>("/songs/analyze", { method: "POST", body: form });
      onCreated(job);
      toast.success(`Đã gửi "${job.title}" cho máy phân tích. Trang này sẽ báo khi xong.`);
      setFile(null);
      setTitle("");
      setArtist("");
    } catch (e) {
      const msg = errorMessage(e);
      setError(msg);
      toast.error(`Không gửi được file: ${msg}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card flex flex-col gap-4 p-6">
      <div>
        <h2 className="font-display text-xl text-ink">
          <AudioLines className="mr-2 inline-block size-5 align-[-0.2em]" aria-hidden />
          Phân tích bài hát bằng AI
        </h2>
        <p className="text-xs text-ink-muted">Tách nguồn âm, nhận nhịp, giai điệu, hợp âm, rồi phối cho piano.</p>
      </div>
      <DropZone accept={AUDIO_ACCEPT} file={file} onFile={setFile} hint="mp3 wav flac ogg m4a - tối đa 50 MB, 10 phút" />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Tên bài (tùy chọn)" value={title} onChange={setTitle} />
        <TextField label="Ca sĩ / tác giả (tùy chọn)" value={artist} onChange={setArtist} />
      </div>
      <RightsConfirm checked={rights} onChange={setRights} />
      <button onClick={submit} disabled={!file || !rights || busy} className="rounded-full bg-mint hover:bg-mint-hover py-2.5 text-sm font-bold text-brand disabled:opacity-40">
        {busy ? "Đang tải lên…" : "Gửi phân tích"}
      </button>
      {error && <p className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
    </section>
  );
}

function JobCard({ job, isAdmin, onChanged }: { job: Job; isAdmin: boolean; onChanged: () => void }) {
  const failed = job.status === "failed";
  const isOmr = job.kind === "omr";
  const currentIdx = STEPS.findIndex((s) => s.id === job.status);
  const pages = typeof job.timings?.pages === "number" ? job.timings.pages : null;
  const text = (isOmr ? OMR_STATUS_TEXT[job.status] : undefined) ?? STATUS_TEXT[job.status] ?? job.message;
  const meta = [
    job.artist,
    isOmr ? (pages ? `${pages} trang ảnh` : "Ảnh sheet") : job.inputDurationSec ? `${Math.round(job.inputDurationSec)} giây` : null,
    job.dispatcher === "kaggle" ? "Xử lý tự động" : "Chờ quản trị viên xử lý",
  ].filter(Boolean);
  return (
    <div className="rounded-2xl border border-line bg-surface-2/60 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">
            {isOmr ? (
              <ScanLine className="mr-1.5 inline-block size-4 align-[-0.2em] text-ink-muted" aria-label="Ảnh sheet" />
            ) : (
              <AudioLines className="mr-1.5 inline-block size-4 align-[-0.2em] text-ink-muted" aria-label="Âm thanh" />
            )}
            {job.title}
          </p>
          <p className="text-xs text-ink-muted">{meta.join(", ")}</p>
        </div>
        {job.status === "succeeded" && job.songId && (
          <div className="flex gap-2">
            <Link href={`/learn/${encodeURIComponent(job.songId)}`} className="rounded-full bg-mint px-3 py-1.5 text-xs font-bold text-brand hover:bg-mint-hover">
              Học
            </Link>
            <Link href={`/editor/${encodeURIComponent(job.songId)}`} className="rounded-full border border-line-strong px-3 py-1.5 text-xs">
              Sửa
            </Link>
          </div>
        )}
      </div>
      <div className="mt-3 flex items-center gap-1.5">
        {STEPS.map((s, i) => {
          const done = !failed && currentIdx >= 0 && i < currentIdx;
          const active = !failed && i === currentIdx;
          return (
            <div key={s.id} className="flex flex-1 flex-col gap-1">
              <div
                className={`h-1.5 rounded-full ${
                  failed ? "bg-rose-400/60" : job.status === "succeeded" || done ? "bg-emerald-400" : active ? "animate-pulse bg-mint" : "bg-surface-2"
                }`}
              />
              <span className={`truncate text-[10px] ${active ? "font-semibold text-brand" : "text-ink-muted"}`}>
                {isOmr && s.id === "running" ? "Đọc ảnh" : s.label}
              </span>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-ink-muted">{text}</p>
      {/* Máy chủ báo trang nào bị bỏ qua: người dùng cần biết để chụp lại trang đó */}
      {isOmr && job.status === "succeeded" && job.message?.includes("bỏ qua") && (
        <p className="mt-1 text-xs text-amber-700">{job.message}</p>
      )}
      {isAdmin && job.message && <p className="mt-1 text-[11px] text-ink-muted/80">Chi tiết (chỉ quản trị viên thấy): {job.message}</p>}
      {failed && (
        <p className="mt-2 text-xs text-rose-700">
          {isAdmin && job.error
            ? `Lỗi: ${job.error}`
            : isOmr
              ? "Hãy chụp lại: thẳng góc với trang giấy, đủ sáng, cả trang nằm trong khung, không có bóng tay. Nếu vẫn lỗi, liên hệ quản trị viên."
              : "Hãy thử lại, hoặc dùng file khác (rõ tiếng, ít tạp âm). Nếu vẫn lỗi, liên hệ quản trị viên."}
        </p>
      )}
      {isAdmin && (job.status === "queued" || job.status === "failed") && job.dispatcher !== "kaggle" && <ManualResult jobId={job.id} omr={isOmr} onDone={onChanged} />}
    </div>
  );
}

/** Admin tự chạy notebook Kaggle rồi upload output (POST /jobs/{id}/result). */
function ManualResult({ jobId, omr, onDone }: { jobId: string; omr: boolean; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [songFile, setSongFile] = useState<File | null>(null);
  const [midi, setMidi] = useState<File | null>(null);
  const [xml, setXml] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Job ảnh sheet: máy chủ dựng bài từ MusicXML oemer xuất ra, không nhận song.json
  const ready = omr ? xml !== null : songFile !== null;

  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    const form = new FormData();
    if (songFile && !omr) form.append("song", songFile);
    if (midi) form.append("midi", midi);
    if (xml) form.append("musicxml", xml);
    try {
      await apiFetch(`/jobs/${encodeURIComponent(jobId)}/result`, { method: "POST", body: form });
      toast.success("Đã nhận kết quả, bài đã vào thư viện.");
      setOpen(false);
      onDone();
    } catch (e) {
      const msg = errorMessage(e);
      setError(msg);
      toast.error(`Không nhận được kết quả: ${msg}`);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="mt-3 text-xs font-semibold text-brand hover:text-ink">
        <Crown className="mr-1 inline-block size-3.5 align-[-0.15em]" aria-hidden />
        Upload kết quả từ Kaggle (thủ công)
      </button>
    );
  }
  return (
    <div className="mt-3 flex flex-col gap-2 rounded-xl border border-line bg-surface-2 p-3 text-xs">
      {!omr && (
        <>
          <label className="flex items-center justify-between gap-2">
            song.json *
            <input type="file" accept=".json,application/json" onChange={(e) => setSongFile(e.target.files?.[0] ?? null)} />
          </label>
          <label className="flex items-center justify-between gap-2">
            song.mid
            <input type="file" accept=".mid,.midi" onChange={(e) => setMidi(e.target.files?.[0] ?? null)} />
          </label>
        </>
      )}
      <label className="flex items-center justify-between gap-2">
        {omr ? "song.musicxml *" : "song.musicxml"}
        <input type="file" accept=".musicxml,.xml" onChange={(e) => setXml(e.target.files?.[0] ?? null)} />
      </label>
      {error && <p className="text-rose-700">{error}</p>}
      <div className="flex gap-2">
        <button onClick={submit} disabled={!ready || busy} className="rounded-full bg-mint px-3 py-1.5 font-bold text-brand disabled:opacity-40">
          {busy ? "Đang gửi…" : "Hoàn tất job"}
        </button>
        <button onClick={() => setOpen(false)} className="rounded-full border border-line px-3 py-1.5">
          Hủy
        </button>
      </div>
    </div>
  );
}
