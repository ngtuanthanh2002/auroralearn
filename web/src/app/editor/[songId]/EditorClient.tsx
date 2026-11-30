"use client";

import { ArrowLeft, Check, Clock, Download, Globe, Lock, Piano, Play, Redo2, RefreshCw, Save, ShieldAlert, TriangleAlert, Undo2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PianoRollEditor } from "@/components/editor/PianoRollEditor";
import { useAuth } from "@/lib/api/auth";
import { apiFetch, loadSong } from "@/lib/api/client";
import { errorMessage, toast } from "@/lib/state/toastStore";
import { getPianoSampler } from "@/lib/audio/pianoSampler";
import { History } from "@/lib/editor/noteEdit";
import { parseChordLabel } from "@/lib/guitar/chordShapes";
import type { ChordEvent, Difficulty, Song, SongNote } from "@/lib/song/types";

type Target = `track:${string}` | `arr:${Difficulty}`;

function notesOf(song: Song, target: Target): SongNote[] {
  if (target.startsWith("track:")) return song.tracks.find((t) => `track:${t.id}` === target)?.notes ?? [];
  const diff = target.slice(4) as Difficulty;
  return song.arrangements.piano[diff]?.notes ?? [];
}

function withNotes(song: Song, target: Target, notes: SongNote[]): Song {
  if (target.startsWith("track:")) {
    return { ...song, tracks: song.tracks.map((t) => (`track:${t.id}` === target ? { ...t, notes } : t)) };
  }
  const diff = target.slice(4) as Difficulty;
  return {
    ...song,
    arrangements: { ...song.arrangements, piano: { ...song.arrangements.piano, [diff]: { difficulty: diff, notes } } },
  };
}

export default function EditorClient({ songId }: { songId: string }) {
  const [song, setSong] = useState<Song | null>(null);
  const [error, setError] = useState<string | null>(null);
  const historyRef = useRef<History<Song> | null>(null);
  // Trạng thái nút hoàn tác/làm lại giữ trong state (không đọc ref khi render).
  const [historyFlags, setHistoryFlags] = useState({ canUndo: false, canRedo: false });
  const [target, setTarget] = useState<Target | null>(null);
  const [saveState, setSaveState] = useState<{ kind: "idle" | "saving" | "saved" | "error"; msg?: string }>({ kind: "idle" });
  const [dirty, setDirty] = useState(false);
  /** Thông tin quản lý lấy riêng từ GET /songs/{id}/info (Song JSON không chứa công khai/quyền sửa). */
  const [info, setInfo] = useState<SongInfo | null>(null);
  const [visibilityError, setVisibilityError] = useState<string | null>(null);
  const { user } = useAuth();
  const pathname = usePathname();
  const [rearrangeState, setRearrangeState] = useState<{ kind: "idle" | "working" | "done" | "error"; msg?: string }>({ kind: "idle" });

  const syncFlags = useCallback(() => {
    const h = historyRef.current;
    setHistoryFlags({ canUndo: Boolean(h?.canUndo), canRedo: Boolean(h?.canRedo) });
  }, []);

  useEffect(() => {
    let alive = true;
    loadSong(songId)
      .then((s) => {
        if (!alive) return;
        historyRef.current = new History(s);
        setSong(s);
        syncFlags();
        const firstTrack = s.tracks[0];
        setTarget(firstTrack ? `track:${firstTrack.id}` : "arr:easy");
        if (s.meta.source !== "demo") {
          fetchInfo(songId)
            .then((i) => alive && setInfo(i))
            .catch(() => alive && setInfo(null));
        }
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [songId, syncFlags]);

  const commit = useCallback(
    (next: Song, record: boolean) => {
      if (record) {
        historyRef.current?.push(next);
        syncFlags();
      }
      setSong(next);
      setDirty(true);
    },
    [syncFlags],
  );

  const undo = useCallback(() => {
    const h = historyRef.current;
    if (!h?.canUndo) return;
    setSong(h.undo());
    syncFlags();
    setDirty(true);
  }, [syncFlags]);

  const redo = useCallback(() => {
    const h = historyRef.current;
    if (!h?.canRedo) return;
    setSong(h.redo());
    syncFlags();
    setDirty(true);
  }, [syncFlags]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  // Sửa xong mà chưa lưu thì hỏi lại trước khi rời trang (dữ liệu chỉ nằm trong bộ nhớ trình duyệt).
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const notes = useMemo(() => (song && target ? notesOf(song, target) : []), [song, target]);

  if (error) return <p className="mx-auto max-w-xl px-5 py-20 text-center text-rose-700">Không tải được bài: {error}</p>;
  if (!song || !target) return <div className="mx-auto h-[70vh] w-full max-w-7xl animate-pulse rounded-3xl bg-surface-2" />;

  const isDemo = song.meta.source === "demo";

  if (!isDemo && !user) {
    return (
      <div className="mx-auto max-w-xl px-5 py-20 text-center">
        <p className="text-ink">Cần đăng nhập để sửa bài trên máy chủ.</p>
        <Link
          href={`/login?next=${encodeURIComponent(pathname ?? "/library")}`}
          className="mt-4 inline-block rounded-full bg-mint px-4 py-2.5 text-sm font-bold text-brand hover:bg-mint-hover"
        >
          Đăng nhập
        </Link>
      </div>
    );
  }
  if (!isDemo && info && !info.canEdit) {
    return (
      <div className="mx-auto max-w-xl px-5 py-20 text-center">
        <p className="text-ink">Bài này của người khác nên bạn chỉ xem được, không sửa được.</p>
        <Link href={`/learn/${encodeURIComponent(song.id)}`} className="mt-4 inline-block rounded-full bg-mint px-4 py-2.5 text-sm font-bold text-brand hover:bg-mint-hover">
          Học bài này
        </Link>
      </div>
    );
  }

  const save = async () => {
    const payload: Song = { ...song, analysis: song.analysis ? { ...song.analysis, edited: true } : song.analysis };
    if (isDemo) {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${song.id}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setDirty(false);
      return;
    }
    setSaveState({ kind: "saving" });
    try {
      // Chế độ công khai đổi riêng qua nút (POST /visibility), không gửi kèm khi lưu nội dung.
      await apiFetch(`/songs/${encodeURIComponent(song.id)}`, { method: "PUT", body: JSON.stringify(payload) });
      setSaveState({ kind: "saved" });
      toast.success(`Đã lưu bài "${song.meta.title}".`);
      // Sửa nội dung bài đã công khai thì máy chủ đưa bài về chờ duyệt lại: đọc lại trạng thái để hiện đúng.
      if (info) fetchInfo(song.id).then(setInfo).catch(() => undefined);
      setDirty(false);
    } catch (e) {
      const msg = errorMessage(e);
      setSaveState({ kind: "error", msg });
      toast.error(`Không lưu được bài: ${msg}`);
    }
  };

  const preview = async () => {
    const sampler = getPianoSampler();
    await sampler.init();
    sampler.releaseAll();
    for (const n of notes) sampler.play(n.midi, n.duration, n.start, n.velocity);
  };

  /** Dựng lại 3 bản phối từ dữ liệu gốc + hợp âm đang sửa (server không lưu; đưa vào lịch sử để hoàn tác được). */
  const rearrange = async () => {
    setRearrangeState({ kind: "working" });
    try {
      const next = await apiFetch<Song>("/songs/rearrange", { method: "POST", body: JSON.stringify(song) });
      commit(next, true);
      setRearrangeState({ kind: "done" });
      toast.success("Đã dựng lại bản phối. Bấm Lưu nếu muốn giữ.");
    } catch (e) {
      const msg = errorMessage(e);
      setRearrangeState({ kind: "error", msg });
      toast.error(`Không dựng lại được bản phối: ${msg}`);
    }
  };

  const updateChord = (i: number, patch: Partial<ChordEvent>) => {
    const chords = song.chords.map((c, k) => (k === i ? { ...c, ...patch } : c));
    // Đồng bộ nhãn hợp âm guitar nếu trùng thời điểm
    const guitar = song.arrangements.guitar.map((g) =>
      Math.abs(g.start - song.chords[i].start) < 1e-6 && patch.label ? { ...g, label: patch.label, shape: null } : g,
    );
    commit({ ...song, chords, arrangements: { ...song.arrangements, guitar } }, true);
  };

  const targets: { id: Target; label: string }[] = [
    ...song.tracks.map((t) => ({ id: `track:${t.id}` as Target, label: `Dữ liệu gốc · ${t.name}` })),
    ...(["easy", "normal", "hard"] as const)
      .filter((d) => song.arrangements.piano[d])
      .map((d) => ({ id: `arr:${d}` as Target, label: `Bản phối ${d === "easy" ? "Dễ" : d === "normal" ? "Vừa" : "Khó"}` })),
  ];

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-5 py-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/library" className="text-xs text-ink-muted hover:text-brand">
            <ArrowLeft className="mr-1 inline-block size-3.5 align-[-0.15em]" aria-hidden />
            Thư viện bài
          </Link>
          <h1 className="mt-1 font-display text-3xl font-medium tracking-tight text-ink">Chỉnh sửa: {song.meta.title}</h1>
          <p className="text-sm text-ink-muted">
            {song.meta.source === "audio" || song.meta.source === "omr" ? "Kết quả máy đọc có thể chưa đúng hoàn toàn: so với bản gốc, sửa nốt, hợp âm tại đây rồi lưu." : "Sửa nốt, hợp âm tại đây rồi lưu."} {song.analysis?.edited ? "· Đã từng chỉnh sửa" : ""}
            {info && <PublishNote info={info} isAdmin={Boolean(user?.isAdmin)} />}
            {visibilityError && <span className="block text-rose-700">{visibilityError}</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={undo} disabled={!historyFlags.canUndo} className="rounded-full border border-line px-3 py-1.5 text-sm disabled:opacity-40">
            <Undo2 className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
            Hoàn tác
          </button>
          <button onClick={redo} disabled={!historyFlags.canRedo} className="rounded-full border border-line px-3 py-1.5 text-sm disabled:opacity-40">
            <Redo2 className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
            Làm lại
          </button>
          <button
            onClick={rearrange}
            disabled={rearrangeState.kind === "working"}
            title="Dựng lại 3 bản phối Dễ, Vừa, Khó từ dữ liệu gốc và hợp âm đang sửa"
            className="rounded-full border border-line px-3 py-1.5 text-sm disabled:opacity-40"
          >
            <RefreshCw className={`mr-1.5 inline-block size-4 align-[-0.2em] ${rearrangeState.kind === "working" ? "animate-spin" : ""}`} aria-hidden />
            {rearrangeState.kind === "working" ? "Đang phối lại…" : "Tạo lại bản phối"}
          </button>
          <button onClick={preview} className="rounded-full border border-line px-3 py-1.5 text-sm">
            <Play className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
            Nghe thử
          </button>
          {info && info.canEdit && (
            <VisibilityButton
              info={info}
              isAdmin={Boolean(user?.isAdmin)}
              onChange={async (makePublic) => {
                setVisibilityError(null);
                try {
                  setInfo(
                    await apiFetch<SongInfo>(`/songs/${encodeURIComponent(song.id)}/visibility`, {
                      method: "POST",
                      body: JSON.stringify({ public: makePublic }),
                    }),
                  );
                  toast.success(makePublic ? "Đã gửi đề nghị đưa bài vào thư viện chung." : "Bài đã chuyển về riêng tư.");
                } catch (e) {
                  const msg = errorMessage(e);
                  setVisibilityError(msg);
                  toast.error(msg);
                }
              }}
            />
          )}
          <Link href={`/learn/${encodeURIComponent(song.id)}`} className="rounded-full border border-line px-3 py-1.5 text-sm">
            <Piano className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
            Học bài
          </Link>
          <button onClick={save} className="rounded-full bg-mint hover:bg-mint-hover px-4 py-1.5 text-sm font-bold text-brand">
            {isDemo ? (
              <>
                <Download className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
                Tải file bài
              </>
            ) : saveState.kind === "saving" ? (
              "Đang lưu…"
            ) : (
              <>
                <Save className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
                Lưu
              </>
            )}
            {dirty ? " (chưa lưu)" : ""}
          </button>
        </div>
      </div>
      {saveState.kind === "saved" && <p className="text-sm text-emerald-700">
          <Check className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
          Đã lưu
        </p>}
      {saveState.kind === "error" && <p className="text-sm text-rose-700">Lưu thất bại: {saveState.msg}</p>}
      {rearrangeState.kind === "done" && (
        <p className="text-sm text-emerald-700">
          <Check className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
          Đã tạo lại 3 bản phối từ dữ liệu gốc và hợp âm hiện tại.{isDemo ? " Bấm Tải file bài để giữ." : " Bấm Lưu để giữ thay đổi."}
        </p>
      )}
      {rearrangeState.kind === "error" && <p className="text-sm text-rose-700">Tạo lại bản phối thất bại: {rearrangeState.msg}</p>}
      {song.analysis?.warnings?.length ? (
        <ul className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-700">
          {song.analysis.warnings.map((w, i) => (
            <li key={i}>
              <TriangleAlert className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
              {w}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="card p-4">
        <div className="mb-3 flex flex-wrap gap-1.5">
          {targets.map((t) => (
            <button
              key={t.id}
              onClick={() => setTarget(t.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${target === t.id ? "bg-brand text-white" : "border border-line text-ink hover:bg-surface-2"}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <PianoRollEditor
          notes={notes}
          onChange={(next, record) => commit(withNotes(song, target, next), record)}
          grid={{ bpm: song.meta.bpm, subdivision: 4 }}
          durationSec={song.meta.durationSec}
          downbeats={song.downbeats}
        />
      </div>

      <div className="card p-4">
        <p className="text-sm font-bold">Hợp âm</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {song.chords.map((c, i) => {
            const recognized = c.label === "N" || parseChordLabel(c.label) !== null;
            return (
              <div key={`${c.start}-${i}-${c.label}`} className="flex items-center gap-2 rounded-full border border-line px-2 py-1.5">
                <span className="w-16 shrink-0 text-[11px] tabular-nums text-ink-muted">{c.start.toFixed(2)}s</span>
                <input
                  defaultValue={c.label}
                  onBlur={(e) => e.target.value !== c.label && updateChord(i, { label: e.target.value.trim() })}
                  className={`w-full rounded bg-surface-2 px-2 py-1 text-sm font-semibold outline-none ${recognized ? "" : "ring-1 ring-amber-400"}`}
                />
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-ink-muted">Ô viền vàng: nhãn hợp âm chưa nhận ra được (ví dụ hợp lệ: C, Am, G7, Fmaj7, Dm7, Bb, F#m).</p>
      </div>
    </div>
  );
}

/** Theo server song_summary: trạng thái duyệt công khai (khách yêu cầu 2026-09-19, giảm rủi ro bản quyền). */
interface SongInfo {
  isPublic: boolean;
  canEdit: boolean;
  publishState?: "private" | "pending" | "public" | "rejected" | "removed";
  moderationNote?: string | null;
}

function fetchInfo(songId: string): Promise<SongInfo> {
  return apiFetch<SongInfo>(`/songs/${encodeURIComponent(songId)}/info`);
}

/**
 * Người dùng thường: Riêng tư -> bấm là GỬI ĐỀ NGHỊ công khai (chờ quản trị viên duyệt); Chờ duyệt -> bấm để rút;
 * Công khai -> bấm để về riêng tư; bài bị gỡ do báo vi phạm thì khóa. Quản trị viên đổi ngay.
 */
function VisibilityButton({ info, isAdmin, onChange }: { info: SongInfo; isAdmin: boolean; onChange: (makePublic: boolean) => void }) {
  const state = info.publishState ?? (info.isPublic ? "public" : "private");
  const cls = "rounded-lg border border-line px-3 py-1.5 text-sm disabled:opacity-60";
  const icon = "mr-1.5 inline-block size-4 align-[-0.2em]";
  if (state === "removed") {
    return (
      <button disabled className={cls} title="Bài đã bị gỡ khỏi thư viện chung do báo cáo vi phạm bản quyền">
        <ShieldAlert className={icon} aria-hidden />
        Đã gỡ khỏi thư viện chung
      </button>
    );
  }
  if (state === "public") {
    return (
      <button onClick={() => onChange(false)} className={cls} title="Đang công khai. Bấm để chuyển về riêng tư">
        <Globe className={icon} aria-hidden />
        Công khai
      </button>
    );
  }
  if (state === "pending") {
    return (
      <button onClick={() => onChange(false)} className={cls} title="Đang chờ quản trị viên duyệt. Bấm để rút đề nghị">
        <Clock className={icon} aria-hidden />
        Chờ duyệt công khai
      </button>
    );
  }
  return (
    <button
      onClick={() => onChange(true)}
      className={cls}
      title={isAdmin ? "Đang riêng tư. Bấm để công khai ngay" : "Đang riêng tư. Bấm để đề nghị đưa vào thư viện chung"}
    >
      <Lock className={icon} aria-hidden />
      {isAdmin ? "Riêng tư" : "Riêng tư, đề nghị công khai"}
    </button>
  );
}

function PublishNote({ info, isAdmin }: { info: SongInfo; isAdmin: boolean }) {
  const state = info.publishState;
  if (state === "pending") return <span className="block">Đã gửi đề nghị công khai, bài hiện với người khác sau khi quản trị viên duyệt.</span>;
  if (state === "rejected")
    return <span className="block text-amber-700">Đề nghị công khai chưa được duyệt{info.moderationNote ? `: ${info.moderationNote}` : "."}</span>;
  if (state === "removed")
    return <span className="block text-rose-700">{info.moderationNote ?? "Bài đã bị gỡ khỏi thư viện chung do báo cáo vi phạm bản quyền."}</span>;
  if (state === "public" && !isAdmin)
    return <span className="block">Bài đang công khai. Lưu thay đổi nội dung thì bài cần được duyệt lại.</span>;
  return null;
}
