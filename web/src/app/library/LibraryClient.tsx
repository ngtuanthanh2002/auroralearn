"use client";

import { ArrowRight, Clock, Download, Flag, Globe, Lock, Pencil, ShieldAlert, Star, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PageHero } from "@/components/layout/PageHero";
import { ReportDialog } from "@/components/library/ReportDialog";
import { SongCover } from "@/components/library/SongCover";
import { type SongPreview } from "@/components/library/SongThumb";
import { apiFetch, apiFetchPage, ApiError, downloadFile } from "@/lib/api/client";
import { DEMO_SONGS } from "@/lib/song/demoSongs";
import { previewFromSong } from "@/lib/song/preview";
import { nextStarAt, starsFor, type SongBest } from "@/lib/song/stars";
import { errorMessage, toast } from "@/lib/state/toastStore";

/**
 * Thư viện bài. Khách góp ý 2026-10-22: "các bài được trình bày dọc xuống, có thêm hình của bài hát đó, rồi có dấu 5 sao
 * để thể hiện mình đã chơi chưa, và chơi được bao nhiêu sao". Mỗi bài là MỘT DÒNG: ảnh xem trước (piano-roll nốt thật
 * của bài, máy chủ trả `preview`), tên và thông tin, số sao từ điểm cao nhất của chính người xem (`myBest`), nút Học ngay.
 */

/** Theo hợp đồng GET /api/songs của server (services/songs.py song_summary). */
interface SongSummary {
  id: string;
  title: string;
  artist?: string | null;
  source: string;
  durationSec: number;
  bpm: number;
  key?: string | null;
  isPublic?: boolean;
  /** Chỉ chủ bài và admin nhận trạng thái thật; người khác chỉ thấy public/private. */
  publishState?: "private" | "pending" | "public" | "rejected" | "removed";
  canEdit?: boolean;
  hasOriginalMidi?: boolean;
  preview?: SongPreview | null;
  /** Ảnh bìa người dùng tải lên (đường dẫn bắt đầu bằng /api), null = dùng hình nốt. */
  coverUrl?: string | null;
  /** Điểm cao nhất và số buổi tập của người đang xem; null khi chưa chơi hoặc chưa đăng nhập. */
  myBest?: SongBest | null;
  /** Bài phân tích bằng lượt Pay-per-song đã hết kỳ: khóa luyện tập, vẫn nằm trong thư viện (máy chủ từ 2026-11-19). */
  locked?: boolean;
}

const SOURCE_LABEL: Record<string, string> = { demo: "Bài mẫu", midi: "MIDI", musicxml: "MusicXML", audio: "AI phân tích", omr: "Ảnh sheet" };

/** Nhãn trạng thái công khai cho chủ bài (khách yêu cầu 2026-09-19: công khai phải qua duyệt). */
const PUBLISH_BADGE = {
  public: { icon: Globe, text: "Công khai" },
  pending: { icon: Clock, text: "Chờ duyệt" },
  rejected: { icon: Lock, text: "Riêng tư, chưa được duyệt" },
  removed: { icon: ShieldAlert, text: "Đã gỡ khỏi thư viện chung" },
  private: { icon: Lock, text: "Riêng tư" },
} as const;

/** Số bài mỗi trang. Trước 2026-10-25 thư viện tải một lượt tới 100 bài kèm hình nốt của từng bài. */
const PAGE_SIZE = 12;

const fmtDuration = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;

export default function LibraryClient() {
  const [songs, setSongs] = useState<SongSummary[] | null>(null);
  const [page, setPage] = useState(0);
  const [total, setTotal] = useState<number | null>(null);
  const [pageLoading, setPageLoading] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [reporting, setReporting] = useState<SongSummary | null>(null);
  const closeReport = useCallback(() => setReporting(null), []);

  useEffect(() => {
    let alive = true;
    apiFetchPage<SongSummary>(`/songs?limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`)
      .then(({ items, total }) => {
        if (!alive) return;
        setSongs(items);
        setTotal(total);
        setServerError(null);
        setPageLoading(false);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        setSongs([]);
        setServerError(e instanceof ApiError ? e.message : String(e));
        setPageLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [page]);

  function goToPage(p: number) {
    setPageLoading(true);
    setPage(p);
    document.querySelector("[data-testid=song-list]")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function patchSong(id: string, patch: Partial<SongSummary>) {
    setSongs((prev) => (prev ?? []).map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }

  async function remove(song: SongSummary) {
    if (!window.confirm(`Xóa hẳn bài "${song.title}"? Các buổi tập của bài này cũng bị xóa.`)) return;
    setDeleting(song.id);
    setDeleteError(null);
    try {
      await apiFetch<void>(`/songs/${encodeURIComponent(song.id)}`, { method: "DELETE" });
      setSongs((prev) => (prev ?? []).filter((s) => s.id !== song.id));
      setTotal((t) => (t === null ? t : Math.max(0, t - 1)));
      toast.success(`Đã xóa bài "${song.title}".`);
    } catch (e: unknown) {
      const msg = errorMessage(e);
      setDeleteError(msg);
      toast.error(`Không xóa được bài: ${msg}`);
    } finally {
      setDeleting(null);
    }
  }

  // Bài mẫu dựng ở client chỉ để vẫn xem được khi KHÔNG kết nối được máy chủ. Máy chủ luôn có bản ghi bài mẫu (nạp lúc
  // khởi động) và nó nằm đúng chỗ trong phân trang, nên khi máy chủ chạy thì không chèn thêm ở client (sẽ bị trùng).
  const serverList = songs ?? [];
  const demos: SongSummary[] = (serverError ? DEMO_SONGS : []).map(({ id, build }) => {
    const s = build();
    return {
      id,
      title: s.meta.title,
      artist: s.meta.artist,
      source: "demo",
      durationSec: s.meta.durationSec,
      bpm: s.meta.bpm,
      key: s.meta.key,
      preview: previewFromSong(s),
    };
  });
  const all = [...demos, ...serverList];

  return (
    <>
      <PageHero width="5xl"
        title="Thư viện bài hát"
        subtitle="Khám phá những giai điệu thú vị, chọn một bài hát có sẵn và bắt đầu chinh phục từng nốt nhạc! Lưu lại thành tích tốt nhất và xem mình tiến bộ qua mỗi lần luyện tập nhé!"
        actions={
          <Link href="/upload" className="btn-pill btn-mint">
            Thêm bài hát
          </Link>
        }
      />
      <div className="mx-auto w-full max-w-5xl px-5 py-8">
        {serverError && (
          <p className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-700">
            Chưa kết nối được máy chủ nên chỉ hiển thị bài mẫu. ({serverError})
          </p>
        )}
        {deleteError && (
          <p className="mb-4 rounded-xl border border-red-400/20 bg-rose-50 px-4 py-3 text-sm text-rose-700">Không xóa được: {deleteError}</p>
        )}

        {songs === null ? (
          <ul className="flex flex-col gap-4">
            {[0, 1, 2].map((i) => (
              <li key={i} className="card h-32 animate-pulse" />
            ))}
          </ul>
        ) : (
          <ul className={`flex scroll-mt-24 flex-col gap-4 transition-opacity ${pageLoading ? "opacity-50" : ""}`} data-testid="song-list" aria-busy={pageLoading}>
            {all.map((s) => {
              const isDemo = s.source === "demo";
              // Bài demo: editor mở được (sửa xong tải file về), nhưng không sửa trực tiếp trên server.
              const canEdit = isDemo || s.canEdit === true;
              const learnHref = `/learn/${encodeURIComponent(s.id)}`;
              return (
                <li key={s.id}>
                  <article className="card flex flex-col gap-4 p-4 transition hover:shadow-[0_14px_36px_rgba(17,22,52,0.16)] sm:flex-row sm:items-center sm:gap-5">
                    {/* Hình của bài: piano-roll vài ô nhịp đầu, vẽ từ nốt thật */}
                    <div className="w-full shrink-0 sm:w-44">
                      <SongCover
                        song={s}
                        href={learnHref}
                        // Theo quyền máy chủ trả: admin sửa được cả bài mẫu (bản ghi trên máy chủ), người khác thì không.
                        editable={s.canEdit === true}
                        onChanged={(coverUrl, publishState) =>
                          patchSong(s.id, {
                            coverUrl,
                            ...(publishState ? { publishState: publishState as SongSummary["publishState"], isPublic: publishState === "public" } : {}),
                          })
                        }
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand">{SOURCE_LABEL[s.source] ?? s.source}</span>
                        {!isDemo && s.canEdit === true && <PublishBadge state={s.publishState ?? (s.isPublic ? "public" : "private")} />}
                        {s.locked && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">
                            <Lock className="size-3" aria-hidden />
                            Pay-per-song hết hạn
                          </span>
                        )}
                      </div>
                      <h2 className="mt-1 font-display text-xl leading-snug text-ink">
                        <Link href={learnHref} className="hover:text-brand">
                          {s.title}
                        </Link>
                      </h2>
                      <p className="text-sm text-ink-muted">{s.artist ?? "Chưa ghi tác giả"}</p>
                      <p className="mt-1.5 flex flex-wrap gap-x-2 text-xs text-ink-muted">
                        <span>{Math.round(s.bpm)} BPM</span>
                        <span aria-hidden>·</span>
                        <span>{fmtDuration(s.durationSec)}</span>
                        {s.key && (
                          <>
                            <span aria-hidden>·</span>
                            <span>{s.key}</span>
                          </>
                        )}
                      </p>
                    </div>

                    <Stars best={s.myBest} />

                    {/* Bề ngang cố định: bài mẫu chỉ có nút Sửa, bài riêng có 3 nút; không cố định thì cột sao lệch giữa các dòng */}
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:w-48 sm:flex-col sm:items-end">
                      {s.locked ? (
                        <Link href="/pricing" className="btn-pill btn-outline px-4 py-2" title="Bài đang khóa luyện tập">
                          <Lock className="size-4" aria-hidden />
                          Mở lại bài
                        </Link>
                      ) : (
                        <Link href={learnHref} className="btn-pill btn-mint px-4 py-2">
                          Học ngay
                          <ArrowRight className="size-4" aria-hidden />
                        </Link>
                      )}
                      <div className="flex items-center gap-1.5">
                        {!isDemo && s.canEdit !== true && s.isPublic && (
                          <button
                            onClick={() => setReporting(s)}
                            className="rounded-full border border-line px-2.5 py-1.5 text-xs text-ink-muted hover:bg-surface-2 hover:text-ink"
                            title="Báo vi phạm bản quyền"
                          >
                            <Flag className="size-3.5" aria-label={`Báo vi phạm bản quyền bài ${s.title}`} />
                          </button>
                        )}
                        {/* Tải file chỉ dành cho người tải bài lên (máy chủ cũng chặn): tránh phát tán bản nhạc của người khác */}
                        {!isDemo && s.canEdit === true && (
                          <button
                            onClick={() =>
                              downloadFile(`/songs/${encodeURIComponent(s.id)}/export.mid`, `${s.title}.mid`)
                                .then(() => toast.success(`Đã tải file MIDI bài "${s.title}".`))
                                .catch((e: unknown) => {
                                  const msg = errorMessage(e);
                                  setDeleteError(msg);
                                  toast.error(`Không tải được file: ${msg}`);
                                })
                            }
                            className="rounded-full border border-line px-2.5 py-1.5 text-xs text-ink hover:bg-surface-2"
                            title="Tải file MIDI"
                          >
                            <Download className="size-3.5" aria-label={`Tải file MIDI bài ${s.title}`} />
                          </button>
                        )}
                        {canEdit && (
                          <Link
                            href={`/editor/${encodeURIComponent(s.id)}`}
                            className="rounded-full border border-line px-2.5 py-1.5 text-xs text-ink hover:bg-surface-2"
                          >
                            <Pencil className="mr-1 inline-block size-3.5 align-[-0.15em]" aria-hidden />
                            Sửa
                          </Link>
                        )}
                        {!isDemo && s.canEdit === true && (
                          <button
                            onClick={() => remove(s)}
                            disabled={deleting === s.id}
                            className="rounded-full border border-line px-2.5 py-1.5 text-xs text-ink transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                            title="Xóa bài"
                          >
                            <Trash2 className="size-3.5" aria-label={`Xóa bài ${s.title}`} />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>
        )}
        {total !== null && total > PAGE_SIZE && <LibraryPager page={page} total={total} busy={pageLoading} onPage={goToPage} />}
        {reporting && <ReportDialog songId={reporting.id} songTitle={reporting.title} onClose={closeReport} />}
      </div>
    </>
  );
}

/** Năm sao theo điểm cao nhất của người xem (lib/song/stars.ts). Chưa đăng nhập hoặc chưa chơi: sao rỗng + "Chưa chơi". */
function Stars({ best }: { best: SongBest | null | undefined }) {
  const stars = starsFor(best);
  const next = nextStarAt(stars);
  const label = stars === 0 ? "Chưa chơi" : `${stars}/5 sao`;
  return (
    <div className="flex shrink-0 flex-col gap-1 sm:w-40 sm:items-center" data-testid="song-stars" data-stars={stars}>
      <div className="flex items-center gap-0.5" role="img" aria-label={label}>
        {[1, 2, 3, 4, 5].map((i) => (
          <Star
            key={i}
            className={`size-5 ${i <= stars ? "fill-amber-400 text-amber-400" : "fill-transparent text-line-strong"}`}
            aria-hidden
          />
        ))}
      </div>
      <p className="text-xs text-ink-muted">
        {best && best.sessions > 0 ? (
          <>
            Tốt nhất <span className="font-semibold text-ink">{Math.round(best.overall)} điểm</span> · {best.sessions} lượt
            {next !== null ? ` · ${next} điểm lên sao` : ""}
          </>
        ) : (
          "Chưa chơi bài này"
        )}
      </p>
    </div>
  );
}

function PublishBadge({ state }: { state: keyof typeof PUBLISH_BADGE }) {
  const { icon: Icon, text } = PUBLISH_BADGE[state] ?? PUBLISH_BADGE.private;
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted" data-testid="publish-badge">
      <Icon className="size-3.5" aria-hidden /> {text}
    </span>
  );
}

/** Phân trang thư viện: Trang trước / số trang / Trang sau. */
function LibraryPager({ page, total, busy, onPage }: { page: number; total: number; busy: boolean; onPage: (p: number) => void }) {
  const pages = Math.ceil(total / PAGE_SIZE);
  const from = page * PAGE_SIZE + 1;
  const to = Math.min(total, (page + 1) * PAGE_SIZE);
  // Hiện tối đa 5 số trang quanh trang hiện tại
  const start = Math.max(0, Math.min(page - 2, pages - 5));
  const nums = Array.from({ length: Math.min(5, pages) }, (_, i) => start + i);
  const btn = "inline-flex h-9 min-w-9 items-center justify-center rounded-full border px-3 text-sm transition disabled:opacity-40";
  return (
    <nav aria-label="Phân trang thư viện" className="mt-8 flex flex-col items-center gap-3">
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <button type="button" className={`${btn} border-line text-ink hover:bg-surface-2`} disabled={page === 0 || busy} onClick={() => onPage(page - 1)}>
          Trang trước
        </button>
        {nums.map((n) => (
          <button
            key={n}
            type="button"
            aria-current={n === page ? "page" : undefined}
            disabled={busy}
            onClick={() => n !== page && onPage(n)}
            className={`${btn} ${n === page ? "border-brand bg-brand font-semibold text-white" : "border-line text-ink hover:bg-surface-2"}`}
          >
            {n + 1}
          </button>
        ))}
        <button type="button" className={`${btn} border-line text-ink hover:bg-surface-2`} disabled={page + 1 >= pages || busy} onClick={() => onPage(page + 1)}>
          Trang sau
        </button>
      </div>
      <p className="text-xs text-ink-muted">
        Bài {from}-{to} trong {total}
      </p>
    </nav>
  );
}
