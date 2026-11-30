"use client";

import { ExternalLink, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { getModeration, moderateSong, resolveReport, type CopyrightReportRow, type ModerationSong } from "@/lib/api/admin";
import { formatDate } from "@/lib/api/billing";
import { errorMessage, toast } from "@/lib/state/toastStore";

type Data = Awaited<ReturnType<typeof getModeration>>;

const SOURCE_LABEL: Record<string, string> = { midi: "MIDI", musicxml: "MusicXML", audio: "File âm thanh", omr: "Ảnh sheet" };
const OUTCOME_LABEL: Record<CopyrightReportRow["status"], string> = {
  open: "Đang mở",
  removed: "Đã gỡ khỏi thư viện chung",
  deleted: "Đã xóa bài",
  rejected: "Bác báo cáo, giữ bài",
};

/**
 * Kiểm duyệt (khách yêu cầu 2026-09-19, giảm rủi ro bản quyền): duyệt bài người dùng đề nghị công khai và xử lý báo
 * cáo vi phạm bản quyền. Mọi quyết định gửi email cho chủ bài (và người báo cáo).
 */
export function ModerationSection({ onChanged, onError }: { onChanged: () => void; onError: (m: string) => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    getModeration()
      .then(setData)
      .catch((e: unknown) => onError(errorMessage(e)));
  }, [onError]);
  useEffect(load, [load]);

  const run = async (key: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(key);
    try {
      await fn();
      toast.success(done);
      load();
      onChanged();
    } catch (e) {
      onError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const decide = (song: ModerationSong, approve: boolean) => {
    const note = approve ? undefined : (window.prompt(`Lý do chưa duyệt "${song.title}" (gửi cho người đăng, có thể để trống):`) ?? undefined);
    if (!approve && note === undefined) return;
    void run(
      `song:${song.id}`,
      () => moderateSong(song.id, approve, note),
      approve ? `Đã duyệt công khai "${song.title}".` : `Đã bác đề nghị công khai "${song.title}".`,
    );
  };

  const resolve = (r: CopyrightReportRow, action: "remove" | "delete" | "reject") => {
    const ask = {
      remove: `Gỡ "${r.songTitle}" khỏi thư viện chung? Người đăng vẫn dùng riêng được nhưng không công khai lại được.`,
      delete: `XÓA HẲN bài "${r.songTitle}"? Không hoàn tác được.`,
      reject: `Bác báo cáo và giữ nguyên bài "${r.songTitle}"?`,
    }[action];
    if (!window.confirm(ask)) return;
    const note = window.prompt("Ghi chú gửi kèm email (có thể để trống):") ?? "";
    const done = { remove: "Đã gỡ bài khỏi thư viện chung.", delete: "Đã xóa hẳn bài.", reject: "Đã bác báo cáo, bài giữ nguyên." }[action];
    void run(`report:${r.id}`, () => resolveReport(r.id, action, note), done);
  };

  const btn = "rounded-lg border border-line px-3 py-1.5 text-xs font-semibold disabled:opacity-40";
  return (
    <section className="mt-8" aria-labelledby="moderation-title">
      <h2 id="moderation-title" className="font-display text-xl text-ink">
        Kiểm duyệt
        {data ? ` (${data.pendingSongs.length} bài chờ duyệt, ${data.openReports.length} báo vi phạm)` : ""}
      </h2>
      <p className="mt-1 text-sm text-ink-muted">
        Bài người dùng tải lên chỉ vào thư viện chung khi được duyệt. Kiểm tra nguồn gốc bản nhạc trước khi duyệt; xem{" "}
        <Link href="/dieu-khoan" className="font-semibold text-brand underline">
          Điều khoản sử dụng
        </Link>
        .
      </p>

      <h3 className="mt-5 text-sm font-semibold text-ink">Đề nghị công khai</h3>
      {data && data.pendingSongs.length === 0 && <p className="mt-2 text-sm text-ink-muted">Không có bài nào chờ duyệt.</p>}
      <ul className="mt-2 flex flex-col gap-2">
        {data?.pendingSongs.map((s) => (
          <li key={s.id} className="card flex flex-wrap items-center justify-between gap-3 rounded-xl p-4" data-testid="pending-song">
            <div className="min-w-0">
              <p className="font-semibold text-ink">
                {s.title}
                {s.artist ? <span className="font-normal text-ink-muted"> - {s.artist}</span> : null}
              </p>
              <p className="text-xs text-ink-muted">
                {SOURCE_LABEL[s.source] ?? s.source}, người đăng {s.ownerEmail ?? "?"}, đề nghị {formatDate(s.requestedAt)}
                {s.rightsConfirmedAt ? `, đã cam kết quyền sử dụng ${formatDate(s.rightsConfirmedAt)}` : ", chưa có cam kết quyền (bài cũ)"}
              </p>
            </div>
            <div className="flex gap-2">
              <Link href={`/learn/${encodeURIComponent(s.id)}`} target="_blank" className={`${btn} text-ink`}>
                <ExternalLink className="mr-1 inline-block size-3.5 align-[-0.15em]" aria-hidden />
                Xem bài
              </Link>
              <button disabled={busy !== null} onClick={() => decide(s, true)} className={`${btn} border-emerald-300 text-emerald-700 hover:bg-emerald-50`}>
                Duyệt công khai
              </button>
              <button disabled={busy !== null} onClick={() => decide(s, false)} className={`${btn} text-ink hover:bg-surface-2`}>
                Chưa duyệt
              </button>
            </div>
          </li>
        ))}
      </ul>

      <h3 className="mt-6 text-sm font-semibold text-ink">
        <ShieldAlert className="mr-1.5 inline-block size-4 align-[-0.2em] text-rose-600" aria-hidden />
        Báo vi phạm bản quyền đang mở
      </h3>
      {data && data.openReports.length === 0 && <p className="mt-2 text-sm text-ink-muted">Không có báo cáo nào đang mở.</p>}
      <ul className="mt-2 flex flex-col gap-2">
        {data?.openReports.map((r) => (
          <li key={r.id} className="card flex flex-col gap-2 rounded-xl p-4" data-testid="open-report">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-semibold text-ink">{r.songTitle}</p>
              <span className="text-xs text-ink-muted">Báo ngày {formatDate(r.createdAt)}</span>
            </div>
            <p className="text-xs text-ink-muted">
              Người báo: {r.name} ({r.email}). Người đăng bài: {r.song?.ownerEmail ?? "bài đã bị xóa"}.
            </p>
            <p className="whitespace-pre-line rounded-lg bg-surface-2 px-3 py-2 text-sm text-ink">{r.reason}</p>
            {r.evidenceUrl && (
              <a href={r.evidenceUrl} target="_blank" rel="noreferrer noopener" className="text-xs font-semibold text-brand underline">
                Bằng chứng: {r.evidenceUrl}
              </a>
            )}
            <div className="flex flex-wrap gap-2">
              {r.songId && (
                <Link href={`/learn/${encodeURIComponent(r.songId)}`} target="_blank" className={`${btn} text-ink`}>
                  <ExternalLink className="mr-1 inline-block size-3.5 align-[-0.15em]" aria-hidden />
                  Xem bài
                </Link>
              )}
              <button disabled={busy !== null || !r.song} onClick={() => resolve(r, "remove")} className={`${btn} border-amber-300 text-amber-700 hover:bg-amber-50`}>
                Gỡ khỏi thư viện chung
              </button>
              <button disabled={busy !== null || !r.song} onClick={() => resolve(r, "delete")} className={`${btn} border-rose-300 text-rose-700 hover:bg-rose-50`}>
                Xóa hẳn bài
              </button>
              <button disabled={busy !== null} onClick={() => resolve(r, "reject")} className={`${btn} text-ink hover:bg-surface-2`}>
                Bác báo cáo
              </button>
            </div>
          </li>
        ))}
      </ul>

      {data && data.recentReports.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm text-ink-muted">Báo cáo đã xử lý gần đây ({data.recentReports.length})</summary>
          <ul className="mt-2 flex flex-col gap-1 text-xs text-ink-muted">
            {data.recentReports.map((r) => (
              <li key={r.id}>
                {formatDate(r.resolvedAt)}: {r.songTitle}, báo bởi {r.email}: {OUTCOME_LABEL[r.status]}
                {r.resolutionNote ? ` (${r.resolutionNote})` : ""}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
