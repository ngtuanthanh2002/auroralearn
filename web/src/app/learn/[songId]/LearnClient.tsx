"use client";

import { ArrowLeft, Camera, ChevronLeft, ChevronRight, Drum, FileMusic, Guitar, Hand, Headphones, Loader2, Maximize2, Minimize2, Music, Pause, Piano, Play, Repeat, Square } from "lucide-react";
import { AnimatePresence } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CameraPanel } from "@/components/camera/CameraPanel";
import { InstrumentControls, InstrumentLaneStrip } from "@/components/instruments/VietnameseInstrument";
import { GuitarPanel } from "@/components/guitar/GuitarPanel";
import { FallingNotes, type NoteVisualStatus } from "@/components/learn/FallingNotes";
import type { FeedbackContext } from "@/components/learn/FeedbackPrompt";
import { ResultsDialog, type PathOutcome, type SessionSummary } from "@/components/learn/ResultsDialog";
import { CurrentChordBadge } from "@/components/learn/CurrentChordBadge";
import { HandPathBar } from "@/components/learn/HandPathBar";
import {
  coversSong,
  fromRuns,
  PASS_SCORE,
  loadLocalProgress,
  mergeProgress,
  nextStep,
  recordRun,
  saveLocalProgress,
  sessionPathScore,
  type PathProgress,
  type PathRun,
} from "@/lib/learn/handPath";
import { toast } from "@/lib/state/toastStore";
import { SheetView } from "@/components/learn/SheetView";
import { PianoKeyboard } from "@/components/piano/PianoKeyboard";
import { InputSourceButtons } from "@/components/practice/InputSourceButtons";
import type { InputSource } from "@/lib/input/types";
import { KeyHintsToggle, useKeyboardMapSync } from "@/components/practice/KeyHintsToggle";
import { TwoHandsHint } from "@/components/practice/TwoHandsHint";
import { useInstrumentSound } from "@/hooks/useInstrumentSound";
import { useInstrumentTuning } from "@/hooks/useInstrumentTuning";
import { usePianoEngine } from "@/hooks/usePianoEngine";
import { ApiError, apiFetch, getToken, loadSong } from "@/lib/api/client";
import { getMetronome } from "@/lib/audio/metronome";
import { getInstrumentSound } from "@/lib/audio/instrumentSampler";
import { getPianoSampler, prefetchPianoSamples } from "@/lib/audio/pianoSampler";
import { getInputBus } from "@/lib/input/sharedBus";
import type { NoteInputEvent } from "@/lib/input/types";
import { buildLanes } from "@/lib/instruments/vietnamese";
import { pianoKeyLabel } from "@/lib/input/computerKeyboard";
import { buildKeyboardLayout, buildLaneLayout, formatNoteLabel, PIANO_MAX_MIDI, PIANO_MIN_MIDI } from "@/lib/music/notes";
import { loadLatencyOffset } from "@/lib/practice/latencyStore";
import { PracticeClock, type LoopRange } from "@/lib/practice/practiceClock";
import { barIndexAt, barRange, buildSessionNoteEvents, dominantSource, dominantSourceOf, findWeakBars, waitNoteEvent, type PlayedDetail, type SessionNoteEvent, type SessionPayload, type WeakBar } from "@/lib/practice/report";
import { DEFAULT_WINDOWS, LiveScorer, scorePerformance, type ExpectedNote } from "@/lib/scoring/matcher";
import { leftChordAssist } from "@/lib/scoring/chordAssist";
import { WaitModeController } from "@/lib/scoring/waitMode";
import type { Difficulty, Finger, GuitarChordEvent, Song, SongNote } from "@/lib/song/types";
import { gridBeatsPerBar } from "@/lib/song/meter";
import { usePianoStore, type GuideKey } from "@/lib/state/pianoStore";

type Phase = "idle" | "playing" | "paused" | "finished";

/** Phát một nốt của phần người học bằng đúng tiếng nhạc cụ đang chọn (đàn dân tộc dùng tiếng đàn, còn lại là piano). */
function playPracticeNote(instrument: string, midi: number, durationSec: number, delaySec: number, velocity: number) {
  if (instrument === "dan-tranh" || instrument === "dan-nguyet") {
    const audio = getInstrumentSound(instrument);
    if (audio.ready) audio.pluck(midi, velocity, delaySec);
    return;
  }
  getPianoSampler().play(midi, durationSec, delaySec, velocity);
}
type HandFilter = "both" | "left" | "right";
type Instrument = "piano" | "guitar" | "dan-tranh" | "dan-nguyet";
/** Nhạc cụ chơi từng nốt một (không phải quạt hợp âm như guitar): dùng chung luồng nốt rơi và chấm điểm. */
const isMelodic = (ins: Instrument) => ins !== "guitar";

const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: "Dễ", normal: "Vừa", hard: "Khó" };
/** Bàn phím (170 px) cộng khoảng đệm dưới của khung sân khấu: phần chiều cao KHÔNG dành cho nốt rơi. */
const KEYBOARD_BLOCK_PX = 226;
const FALL_HEIGHT_DEFAULT = 340;
const FALL_HEIGHT_MIN = 220;
const FALL_HEIGHT_MAX = 460;
const LOOKAHEAD_SCHEDULE = 0.15;
/** Chờ mẫu âm quá lâu thì hiện nút vào bài luôn (khách mạng yếu báo 2026-09-20: nút kẹt "Đang tải âm thanh..."). */
const AUDIO_SLOW_MS = 5000;
/** Điệu quạt mặc định khi bài chưa có (mỗi ký tự = ½ phách). */
const DEFAULT_STRUM = "D-DU-UDU";
/** Chủ dự án chốt 2026-09-14: web chỉ hiển thị piano. Code guitar giữ nguyên, đổi thành true để bật lại. */
const SHOW_GUITAR = false;

/** Chờ quá lâu thì nói rõ mạng đang chậm thay vì để người dùng nhìn ô xám (khách báo 2026-09-20). */
const SLOW_LOAD_MS = 8000;

const CHORD_ASSIST_KEY = "pianoai.learn.chordAssist";
const CAMERA_LARGE_KEY = "pianoai.learn.cameraLarge";

function loadCameraLarge(): boolean {
  try {
    return localStorage.getItem(CAMERA_LARGE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Hợp âm một chạm: bật sẵn, trừ khi người học đã tự tắt (lưu trên máy). Trang này chỉ dựng ở trình duyệt. */
/** Bài có phần của cả hai tay (mới cần lộ trình tay phải -> tay trái -> hai tay). */
function hasTwoHands(notes: readonly SongNote[]): boolean {
  return notes.some((n) => n.hand === "left") && notes.some((n) => (n.hand ?? "right") === "right");
}

function loadChordAssist(): boolean {
  try {
    return localStorage.getItem(CHORD_ASSIST_KEY) !== "0";
  } catch {
    return true;
  }
}

export default function LearnClient({ songId }: { songId: string }) {
  const [song, setSong] = useState<Song | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // 402: bài Pay-per-song đã hết kỳ (máy chủ khóa luyện tập, bài vẫn trong thư viện).
  const [locked, setLocked] = useState(false);
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Bấm "Tải lại" -> dọn lỗi ngay trong handler (lint React Compiler cấm setState thẳng trong effect).
  const retry = useCallback(() => {
    setLoadError(null);
    setSlow(false);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let alive = true;
    const slowTimer = setTimeout(() => alive && setSlow(true), SLOW_LOAD_MS);
    loadSong(songId)
      .then((s) => alive && setSong(s))
      .catch((e: unknown) => {
        if (!alive) return;
        setLocked(e instanceof ApiError && e.status === 402);
        setLoadError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => clearTimeout(slowTimer));
    return () => {
      alive = false;
      clearTimeout(slowTimer);
    };
  }, [songId, attempt]);

  if (loadError) {
    return (
      <div className="mx-auto max-w-xl px-5 py-20 text-center">
        <p className="text-lg font-semibold">{locked ? "Bài đang khóa luyện tập" : "Không tải được bài hát"}</p>
        <p className="mt-2 text-sm text-ink-muted">{loadError}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {locked ? (
            <Link
              href="/pricing"
              className="rounded-full bg-mint px-4 py-2 text-sm font-semibold text-brand hover:bg-mint-hover"
            >
              Xem gói để mở lại
            </Link>
          ) : (
            <button
              type="button"
              onClick={retry}
              className="rounded-full bg-mint px-4 py-2 text-sm font-semibold text-brand hover:bg-mint-hover"
            >
              Thử lại
            </button>
          )}
          <Link href="/library" className="rounded-full border border-line px-4 py-2 text-sm hover:bg-surface-2">
            <ArrowLeft className="mr-1 inline-block size-3.5 align-[-0.15em]" aria-hidden />
            Về thư viện
          </Link>
        </div>
      </div>
    );
  }
  if (!song) return <SongLoading slow={slow} onRetry={retry} />;
  return <LearnSession song={song} />;
}

/** Màn hình chờ có chữ: trước đây chỉ là ô xám nên mạng chậm trông y như trang lỗi (khách báo 2026-09-20). */
function SongLoading({ slow, onRetry }: { slow: boolean; onRetry: () => void }) {
  return (
    <div className="mx-auto flex h-[70vh] w-full max-w-7xl flex-col items-center justify-center gap-3 rounded-3xl bg-surface-2 px-6 text-center">
      <Loader2 className="size-7 animate-spin text-brand" aria-hidden />
      <p className="text-sm font-semibold text-ink" role="status">
        Đang tải bài hát...
      </p>
      {slow ? (
        <>
          <p className="max-w-md text-sm text-ink-muted">
            Mạng đang chậm nên dữ liệu bài về lâu hơn bình thường. Bạn chờ thêm một chút, hoặc bấm Tải lại.
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-2"
          >
            Tải lại
          </button>
        </>
      ) : null}
    </div>
  );
}

function LearnSession({ song }: { song: Song }) {
  // Tải trước file mẫu piano ngay khi mở bài: nhấn phím xong không phải chờ 8-12 giây "Đang tải âm thanh".
  useEffect(() => {
    prefetchPianoSamples();
  }, []);

  const availableDiffs = (["easy", "normal", "hard"] as const).filter((d) => song.arrangements.piano[d]);
  // Tham số URL từ gợi ý luyện tập (/progress): ?start=&end=&tempo=&difficulty=&mode=
  const [initial] = useState<{
    difficulty: Difficulty | null;
    mode: "play" | "wait" | null;
    tempo: number | null;
    loop: LoopRange | null;
  }>(() => {
    const q = new URLSearchParams(window.location.search);
    const num = (k: string) => {
      const v = q.get(k);
      return v !== null && Number.isFinite(Number(v)) ? Number(v) : null;
    };
    const d = q.get("difficulty");
    const m = q.get("mode");
    const start = num("start");
    const end = num("end");
    const tempoQ = num("tempo");
    return {
      difficulty: d === "easy" || d === "normal" || d === "hard" ? (song.arrangements.piano[d] ? d : null) : null,
      mode: m === "play" || m === "wait" ? m : null,
      tempo: tempoQ !== null ? Math.min(1.2, Math.max(0.5, tempoQ)) : null,
      loop: start !== null && end !== null && end > start && (start > 0 || end < song.meta.durationSec - 1e-6) ? { start, end } : null,
    };
  });
  const [instrument, setInstrument] = useState<Instrument>("piano");
  const [difficulty, setDifficulty] = useState<Difficulty>(initial.difficulty ?? availableDiffs[0] ?? "easy");
  const [modeSetting, setMode] = useState<"play" | "wait">(initial.mode ?? "wait");
  const [tempo, setTempo] = useState(initial.tempo ?? 0.8);
  // Lộ trình (khách 2026-11-27): mở bài thì vào thẳng bước nên tập tiếp (người mới: tay phải). Lúc này chỉ có tiến độ
  // lưu trên máy; tiến độ từ máy chủ về sau không tự đổi tay đang chọn để khỏi giật giao diện.
  const [handFilter, setHandFilter] = useState<HandFilter>(() => {
    const d = initial.difficulty ?? availableDiffs[0] ?? "easy";
    const notes = song.arrangements.piano[d]?.notes ?? song.tracks.flatMap((t) => t.notes);
    if (!hasTwoHands(notes)) return "both";
    return nextStep(loadLocalProgress(song.id, d)) ?? "both";
  });
  const [showCamera, setShowCamera] = useState(false);
  /** Camera phóng to (video nằm trên vùng nốt rơi, bề ngang tối đa 64rem). Khách báo 2026-10-22 "camera hơi bé". */
  const [cameraLarge, setCameraLargeState] = useState(loadCameraLarge);
  const setCameraLarge = (on: boolean) => {
    setCameraLargeState(on);
    try {
      localStorage.setItem(CAMERA_LARGE_KEY, on ? "1" : "0");
    } catch {
      /* localStorage có thể bị chặn */
    }
  };
  /** Hợp âm một chạm cho tay trái ở chế độ Chờ nốt (lib/scoring/chordAssist.ts). Bật sẵn cho người mới. */
  const [chordAssist, setChordAssistState] = useState(loadChordAssist);
  const setChordAssist = (on: boolean) => {
    setChordAssistState(on);
    try {
      localStorage.setItem(CHORD_ASSIST_KEY, on ? "1" : "0");
    } catch {
      /* localStorage có thể bị chặn */
    }
  };
  /** Nhắc ngón khi camera thấy người học dùng ngón khác ngón gợi ý (chỉ nhắc, không trừ điểm). */
  const [fingerHint, setFingerHint] = useState<string | null>(null);
  /**
   * Nghe nốt mẫu khi luyện (bật sẵn). Khách báo 19.09.26 "bài hát ở thư viện chưa phát ra tiếng khi luyện": ở mặc định
   * (piano, hai tay) máy KHÔNG phát nốt nào của bài, chỉ có máy đếm nhịp. Chế độ chấm điểm: máy chơi nhỏ phần của người
   * học đúng nhịp; chế độ chờ: máy phát nhỏ nốt cần bấm khi tới lượt (không chồng lên tiếng người học bấm).
   */
  const [playAlong, setPlayAlong] = useState(true);
  /** Đang "Nghe mẫu": máy chơi cả bài, không chấm điểm. */
  const [listening, setListening] = useState(false);
  /** Đang tải mẫu âm trước khi chạy bài. */
  const [preparing, setPreparing] = useState(false);
  /** Tải mẫu âm lâu hơn thường lệ: hiện nút vào bài luôn, không bắt người học ngồi nhìn nút xám. */
  const [audioSlow, setAudioSlow] = useState(false);
  /** Gọi để thôi chờ mẫu âm và vào bài ngay (mẫu âm về sau vẫn được dùng). */
  const skipAudioRef = useRef<(() => void) | null>(null);
  /** Hiện bản nhạc (sheet) của bản phối đang tập. */
  const [showSheet, setShowSheet] = useState(false);
  const [metronomeOn, setMetronomeOn] = useState(true);
  const [loop, setLoop] = useState<LoopRange | null>(initial.loop);
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "skipped" | "error">("idle");
  const [feedbackContext, setFeedbackContext] = useState<FeedbackContext | null>(null);
  const [saveMessage, setSaveMessage] = useState<string>();
  const [passToast, setPassToast] = useState<string | null>(null);
  /** Người học nhấn phím khi bài chưa chạy (chế độ chấm điểm): nhắc bấm Bắt đầu. */
  const [idleHint, setIdleHint] = useState(false);
  /** Chế độ chờ: nhóm nốt đang chờ (chỉ số nhóm + các nốt chưa nhấn) để hiện thành chữ trên vùng nốt rơi. */
  const [waiting, setWaiting] = useState<{ index: number; midis: number[]; left: number[] }>({ index: -1, midis: [], left: [] });

  /** Tiến độ lộ trình lưu trên máy, theo `${songId}.${difficulty}` (đọc lười từ localStorage khi chưa có). */
  const [localPaths, setLocalPaths] = useState<Record<string, PathProgress>>({});
  /** Buổi tập của bài này lấy từ máy chủ (người đã đăng nhập): tiến độ đi theo tài khoản, không theo máy. */
  const [serverRuns, setServerRuns] = useState<PathRun[]>([]);
  const [pathOutcome, setPathOutcome] = useState<PathOutcome | null>(null);
  useEffect(() => {
    if (!getToken()) return;
    let alive = true;
    apiFetch<{ hand: string; difficulty: string; mode: string; rangeStart: number; rangeEnd: number; result: { overall: number; noteAccuracy: number; precision: number } }[]>(
      `/sessions?songId=${encodeURIComponent(song.id)}&limit=1000`,
    )
      .then((rows) => {
        if (!alive) return;
        setServerRuns(
          rows.map((r) => ({ hand: r.hand, difficulty: r.difficulty, score: sessionPathScore(r), rangeStart: r.rangeStart, rangeEnd: r.rangeEnd })),
        );
      })
      .catch(() => {
        /* không lấy được thì vẫn còn tiến độ trên máy */
      });
    return () => {
      alive = false;
    };
  }, [song.id]);

  // Guitar không dùng chế độ chờ nốt piano.
  const mode = instrument === "guitar" ? "play" : modeSetting;

  const allNotes: SongNote[] = useMemo(() => {
    const arr = song.arrangements.piano[difficulty]?.notes;
    if (arr && arr.length) return arr;
    return song.tracks.flatMap((t) => t.notes).sort((a, b) => a.start - b.start);
  }, [song, difficulty]);

  const melodyNotes: SongNote[] = useMemo(() => {
    const melody = song.tracks.find((t) => t.role === "melody")?.notes;
    return melody && melody.length ? melody : allNotes.filter((n) => (n.hand ?? "right") === "right");
  }, [song, allNotes]);

  const practiceNotes = useMemo(() => {
    if (instrument === "guitar") return [];
    // Đàn tranh và đàn nguyệt chơi một dòng giai điệu, không chơi hai tay như piano.
    if (instrument !== "piano") return melodyNotes;
    return handFilter === "both" ? allNotes : allNotes.filter((n) => (n.hand ?? "right") === handFilter);
  }, [allNotes, handFilter, instrument, melodyNotes]);

  /** Cao độ của phần người học chơi (trong ô nhịp đang lặp nếu có), đặt vào khung camera ở chế độ Trên không. */
  const cameraSongMidis = useMemo(() => {
    const inRange = practiceNotes.filter((n) => !loop || (n.start >= loop.start - 1e-9 && n.start < loop.end - 1e-9));
    return [...new Set((inRange.length ? inRange : practiceNotes).map((n) => n.midi))].sort((a, b) => a - b);
  }, [practiceNotes, loop]);

  const autoNotes = useMemo(() => {
    if (instrument === "guitar") return melodyNotes;
    // Đàn dân tộc: phần đệm do máy chơi để người học chỉ lo dòng giai điệu.
    if (instrument !== "piano") return allNotes.filter((n) => !melodyNotes.includes(n));
    return handFilter === "both" ? [] : allNotes.filter((n) => (n.hand ?? "right") !== handFilter);
  }, [allNotes, handFilter, instrument, melodyNotes]);

  const guitarEvents: GuitarChordEvent[] = useMemo(() => {
    if (song.arrangements.guitar.length) return song.arrangements.guitar;
    return song.chords.map((c) => ({ start: c.start, end: c.end, label: c.label, shape: null, strum: DEFAULT_STRUM }));
  }, [song]);

  const layout = useMemo(() => {
    const midis = allNotes.map((n) => n.midi);
    const min = midis.length ? Math.min(...midis) : 60;
    const max = midis.length ? Math.max(...midis) : 72;
    let low = Math.floor(min / 12) * 12;
    let high = Math.ceil((max + 1) / 12) * 12;
    if (high - low < 24) high = low + 24;
    low = Math.max(PIANO_MIN_MIDI, low);
    high = Math.min(PIANO_MAX_MIDI, high);
    return buildKeyboardLayout(low, high);
  }, [allNotes]);

  // Đàn tranh / đàn nguyệt: nốt rơi, dải dây và camera dùng CHUNG bố cục làn theo cao độ có trên đàn (19.09.26: trước
  // đây nốt rơi theo bố cục phím piano nên không khớp gì với dây bên dưới, nốt không có trên đàn thì "không thấy đâu").
  const folk = instrument === "dan-tranh" || instrument === "dan-nguyet" ? instrument : null;
  const inst = useInstrumentTuning(folk);
  const melodyMidis = useMemo(() => melodyNotes.map((n) => n.midi), [melodyNotes]);
  const instSpec = inst?.spec ?? null;
  const instTuning = inst?.tuning ?? null;
  const lanes = useMemo(
    () => (instSpec && instTuning ? buildLanes(instSpec, instTuning, melodyMidis) : null),
    [instSpec, instTuning, melodyMidis],
  );
  const practiceLayout = useMemo(() => (lanes ? buildLaneLayout(lanes.map((l) => l.midi)) : layout), [lanes, layout]);
  // Bàn phím máy tính: piano thì phím Z = nốt thấp nhất của bàn phím bài học; đàn dân tộc thì mỗi phím một làn.
  const laneKeys = useMemo(() => (lanes ? lanes.filter((l) => l.kind !== "out").map((l) => l.midi) : null), [lanes]);
  useKeyboardMapSync(layout.lowMidi, laneKeys);
  const bendMidis = useMemo(() => new Set((lanes ?? []).filter((l) => l.kind !== "string").map((l) => l.midi)), [lanes]);

  const songEnd = useMemo(() => Math.max(song.meta.durationSec, ...allNotes.map((n) => n.start + n.duration)), [song, allNotes]);
  const showPath = instrument === "piano" && hasTwoHands(allNotes);
  const pathKey = `${song.id}.${difficulty}`;
  const pathProgress = useMemo(
    () => mergeProgress(localPaths[pathKey] ?? loadLocalProgress(song.id, difficulty), fromRuns(serverRuns, difficulty, songEnd)),
    [localPaths, pathKey, song.id, difficulty, serverRuns, songEnd],
  );
  const pathProgressRef = useRef(pathProgress);
  useEffect(() => {
    pathProgressRef.current = pathProgress;
  }, [pathProgress]);

  const beatDur = 60 / song.meta.bpm;
  const beatsPerBar = gridBeatsPerBar(song.meta.timeSignature);

  // ===== Trạng thái thời gian thực (ref - không re-render mỗi frame) =====
  const clockRef = useRef(new PracticeClock());
  const getChordTime = useCallback(() => clockRef.current.songTime(), []);
  const statusRef = useRef(new Map<string, NoteVisualStatus>());
  const scorerRef = useRef<LiveScorer | null>(null);
  const waitRef = useRef<WaitModeController | null>(null);
  const playedRef = useRef<PlayedDetail[]>([]);
  const waitStatsRef = useRef({ correct: 0, wrong: 0, startedWall: 0 });
  /** Chế độ chờ: nguồn nhập của từng lần bấm thật (không tính nốt hợp âm tự phát) - để lưu inputSource đúng. */
  const waitSourcesRef = useRef<InputSource[]>([]);
  /** Chế độ chờ: sự kiện từng nốt (đúng ngay / đúng sau khi bấm sai) và nhóm nốt hiện tại đã bị bấm sai chưa. */
  const waitEventsRef = useRef<SessionNoteEvent[]>([]);
  const waitGroupErrorRef = useRef(false);
  const scheduledUntilRef = useRef(0);
  const startedAtRef = useRef<string>(new Date().toISOString());
  const guideSigRef = useRef("");
  const waitSigRef = useRef("");
  const passRef = useRef(0);
  /** Tốc độ thấp nhất đã dùng trong lượt chơi: kéo chậm lại giữa chừng thì không tính là chơi ở tốc độ cuối. */
  const tempoUsedRef = useRef(1);
  const phaseRef = useRef<Phase>("idle");
  const listenRef = useRef(false);
  /** Thời gian bài hiện tại, hàm ổn định (dùng cho bản nhạc). */
  const getSongTime = useCallback(() => clockRef.current.songTime(), []);
  /** Chế độ chờ: nhóm nốt đã phát nốt mẫu (để chỉ phát một lần mỗi nhóm). */
  const cuedGroupRef = useRef(-1);
  const configRef = useRef({ instrument, mode, practiceNotes, autoNotes, loop, metronomeOn, songEnd, beatDur, beatsPerBar, song, difficulty, tempo, handFilter, playAlong, chordAssist, showPath });
  useEffect(() => {
    configRef.current = { instrument, mode, practiceNotes, autoNotes, loop, metronomeOn, songEnd, beatDur, beatsPerBar, song, difficulty, tempo, handFilter, playAlong, chordAssist, showPath };
  });
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const expectedFor = (notes: readonly SongNote[], range: LoopRange | null): ExpectedNote[] =>
    notes
      .filter((n) => !range || (n.start >= range.start - 1e-9 && n.start < range.end - 1e-9))
      .map((n) => ({ id: n.id, midi: n.midi, start: n.start, duration: n.duration }));

  const finish = useCallback(() => {
    const cfg = configRef.current;
    const clock = clockRef.current;
    clock.pause();
    getPianoSampler().releaseAll();
    usePianoStore.getState().setGuide({});
    if (listenRef.current) {
      // Nghe mẫu: không chấm, không lưu
      listenRef.current = false;
      setListening(false);
      setPhase("idle");
      return;
    }
    setPhase("finished");
    if (!isMelodic(cfg.instrument)) return; // guitar: thống kê quạt hiển thị trực tiếp trong GuitarPanel

    const expected = expectedFor(cfg.practiceNotes, cfg.loop);
    const played = playedRef.current;
    const result = scorePerformance(expected, played, { window: DEFAULT_WINDOWS[cfg.difficulty] });
    const range = cfg.loop ?? { start: 0, end: cfg.songEnd };
    let payload: SessionPayload;

    if (cfg.mode === "wait") {
      const ws = waitStatsRef.current;
      setSummary({
        mode: "wait",
        correct: ws.correct,
        wrong: ws.wrong,
        expectedCount: expected.length,
        durationSec: performance.now() / 1000 - ws.startedWall,
      });
      // Chế độ chờ vẫn lưu buổi tập (nếu không, người mới chơi mặc định ở chế độ này sẽ không có gì trong Tiến độ).
      // Điểm = tỉ lệ gõ đúng ngay lần đầu; KHÔNG gửi số liệu nhịp (count 0) vì chế độ chờ không đo được nhịp.
      const attempts = ws.correct + ws.wrong;
      const waitAccuracy = expected.length > 0 ? ws.correct / expected.length : 0;
      const waitPrecision = attempts > 0 ? ws.correct / attempts : 0;
      // F1 của chế độ chờ tính từ chính số liệu chờ (trước đây lấy từ scorePerformance trên danh sách rỗng → luôn 0).
      const waitF1 = waitAccuracy + waitPrecision > 0 ? (2 * waitAccuracy * waitPrecision) / (waitAccuracy + waitPrecision) : 0;
      payload = {
        songId: cfg.song.id,
        difficulty: cfg.difficulty,
        mode: "wait",
        tempoFactor: tempoUsedRef.current,
        hand: cfg.handFilter,
        // Chế độ chờ không ghi playedRef → dominantSource(played) luôn ra "pointer"; dùng nguồn của các lần bấm chờ.
        inputSource: dominantSourceOf(waitSourcesRef.current),
        startedAt: startedAtRef.current,
        durationSec: range.end - range.start,
        rangeStart: range.start,
        rangeEnd: range.end,
        result: {
          overall: attempts > 0 ? Math.round((1000 * ws.correct) / attempts) / 10 : 0,
          noteAccuracy: waitAccuracy,
          precision: waitPrecision,
          f1: waitF1,
          timing: { count: 0, meanOffset: 0, meanAbsOffset: 0, stdOffset: 0, driftSlope: 0, onTimeRatio: 0 },
        },
        noteEvents: waitEventsRef.current,
      };
    } else {
      const weakBars = findWeakBars(expected, result, cfg.song.downbeats, cfg.songEnd);
      setSummary({ mode: "play", result, expectedCount: expected.length, weakBars });
      payload = {
        songId: cfg.song.id,
        difficulty: cfg.difficulty,
        mode: "play",
        tempoFactor: tempoUsedRef.current,
        hand: cfg.handFilter,
        inputSource: dominantSource(played),
        startedAt: startedAtRef.current,
        durationSec: range.end - range.start,
        rangeStart: range.start,
        rangeEnd: range.end,
        result: { overall: result.overall, noteAccuracy: result.noteAccuracy, precision: result.precision, f1: result.f1, timing: result.timing },
        noteEvents: buildSessionNoteEvents(cfg.practiceNotes, played, result),
      };
    }

    // Lộ trình tay phải -> tay trái -> hai tay: điểm tính như bảng kết quả hiện cho người học (chế độ Chờ nốt:
    // đúng / max(số nốt, số lần bấm), nên dừng giữa bài không được điểm cao).
    if (cfg.showPath && !cfg.loop) {
      const hand = cfg.handFilter;
      const pathScore =
        cfg.mode === "wait"
          ? expected.length > 0
            ? (100 * waitStatsRef.current.correct) / Math.max(expected.length, waitStatsRef.current.correct + waitStatsRef.current.wrong)
            : 0
          : result.overall;
      const pathRun: PathRun = { hand, difficulty: cfg.difficulty, score: pathScore, rangeStart: range.start, rangeEnd: range.end };
      const counted = coversSong(range.start, range.end, cfg.songEnd);
      const key = `${cfg.song.id}.${cfg.difficulty}`;
      if (counted) {
        const local = recordRun(loadLocalProgress(cfg.song.id, cfg.difficulty), pathRun, cfg.difficulty, cfg.songEnd);
        saveLocalProgress(cfg.song.id, cfg.difficulty, local);
        setLocalPaths((m) => ({ ...m, [key]: local }));
      }
      const after = recordRun(pathProgressRef.current, pathRun, cfg.difficulty, cfg.songEnd);
      const passed = counted && pathScore >= PASS_SCORE;
      setPathOutcome({
        hand,
        score: pathScore,
        counted,
        passed,
        next: nextStep(after),
        // Hợp âm một chạm: nốt tự kêu không tính là nốt đúng, nên bật nó thì bước tay trái / hai tay khó đạt 80 điểm.
        assistBlocked: !passed && cfg.mode === "wait" && cfg.chordAssist && hand !== "right",
      });
    } else {
      setPathOutcome(cfg.showPath && cfg.loop ? { hand: cfg.handFilter, score: 0, counted: false, passed: false, next: null, assistBlocked: false } : null);
    }

    const feedbackBase: FeedbackContext = {
      songId: payload.songId,
      mode: payload.mode,
      instrument: cfg.instrument,
      inputSource: payload.inputSource,
      score: payload.result.overall,
    };
    setFeedbackContext(feedbackBase);

    if (!getToken()) {
      setSaveState("skipped");
      return;
    }
    setSaveState("saving");
    apiFetch<{ id: string }>("/sessions", { method: "POST", body: JSON.stringify(payload) })
      .then((saved) => {
        setSaveState("saved");
        setFeedbackContext({ ...feedbackBase, sessionId: saved.id });
      })
      .catch((e: unknown) => {
        setSaveState("error");
        setSaveMessage(e instanceof Error ? e.message : String(e));
      });
  }, []);

  const resetRun = useCallback((range: LoopRange | null) => {
    const cfg = configRef.current;
    const expected = expectedFor(cfg.practiceNotes, range);
    statusRef.current = new Map();
    scorerRef.current = new LiveScorer(expected, DEFAULT_WINDOWS[cfg.difficulty]);
    waitRef.current = new WaitModeController(expected);
    playedRef.current = [];
    waitStatsRef.current = { correct: 0, wrong: 0, startedWall: performance.now() / 1000 };
    waitEventsRef.current = [];
    waitSourcesRef.current = [];
    waitGroupErrorRef.current = false;
    guideSigRef.current = "";
    tempoUsedRef.current = configRef.current.tempo;
  }, []);

  const start = useCallback(async (listen = false) => {
    // Đợi mẫu âm tải xong rồi mới chạy đồng hồ: trước 2026-09-19 đồng hồ chạy ngay, mọi nốt đệm rơi vào lúc đang tải bị
    // bỏ qua vĩnh viễn (pianoSampler bỏ lệnh phát khi chưa sẵn sàng, còn lịch phát vẫn tiến lên).
    // Khách báo 2026-09-20: nút kẹt ở chữ "Đang tải âm thanh..." mãi không vào bài. `init()` nay luôn kết thúc
    // trong thời gian có hạn, và người học vẫn có nút vào bài ngay khi mạng chậm.
    setPreparing(true);
    setAudioSlow(false);
    const slowTimer = setTimeout(() => setAudioSlow(true), AUDIO_SLOW_MS);
    const skipped = new Promise<void>((resolve) => {
      skipAudioRef.current = resolve;
    });
    try {
      const inst = configRef.current.instrument;
      await Promise.race([
        Promise.all([
          getPianoSampler().init(),
          inst === "dan-tranh" || inst === "dan-nguyet" ? getInstrumentSound(inst).init() : Promise.resolve(),
        ]),
        skipped,
      ]);
    } catch (err) {
      console.error("Không tải được âm thanh", err);
    } finally {
      clearTimeout(slowTimer);
      skipAudioRef.current = null;
      setAudioSlow(false);
      setPreparing(false);
    }
    listenRef.current = listen;
    setListening(listen);
    setIdleHint(false);
    cuedGroupRef.current = -1;
    const cfg = configRef.current;
    const clock = clockRef.current;
    clock.latencyOffset = loadLatencyOffset();
    resetRun(cfg.loop);
    passRef.current = 0;
    setSummary(null);
    setSaveState("idle");
    startedAtRef.current = new Date().toISOString();
    const from = cfg.loop?.start ?? 0;
    clock.setLoop(null);
    clock.pause();
    clock.setTempo(cfg.tempo);
    clock.seek(from - cfg.beatDur * cfg.beatsPerBar); // đếm vào 1 ô nhịp
    scheduledUntilRef.current = clock.songTime();
    clock.play();
    setPhase("playing");
  }, [resetRun]);

  // `onNote` có danh sách phụ thuộc rỗng nên gọi `start` qua ref (start đổi theo resetRun).
  const startRef = useRef(start);
  useEffect(() => {
    startRef.current = start;
  }, [start]);

  const togglePause = () => {
    const clock = clockRef.current;
    if (phase === "playing") {
      clock.pause();
      getPianoSampler().releaseAll();
      setPhase("paused");
    } else if (phase === "paused") {
      scheduledUntilRef.current = clock.songTime();
      clock.play();
      setPhase("playing");
    }
  };

  const stop = () => {
    if (phase === "playing" || phase === "paused") finish();
  };

  // Đổi tốc độ khi đang chơi
  useEffect(() => {
    const clock = clockRef.current;
    clock.setTempo(tempo);
    scheduledUntilRef.current = clock.songTime();
    tempoUsedRef.current = Math.min(tempoUsedRef.current, tempo);
  }, [tempo]);

  // ===== Vòng lặp chính =====
  useEffect(() => {
    let raf = 0;
    const loopFn = () => {
      raf = requestAnimationFrame(loopFn);
      if (phaseRef.current !== "playing") return;
      const cfg = configRef.current;
      const clock = clockRef.current;
      let t = clock.songTime();
      const rangeEnd = cfg.loop?.end ?? cfg.songEnd;

      // Hết đoạn / hết bài
      if (t >= rangeEnd + (cfg.loop ? 0 : 0.6)) {
        if (cfg.loop && cfg.mode === "play") {
          if (isMelodic(cfg.instrument)) {
            const expected = expectedFor(cfg.practiceNotes, cfg.loop);
            const r = scorePerformance(expected, playedRef.current, { window: DEFAULT_WINDOWS[cfg.difficulty] });
            passRef.current += 1;
            setPassToast(`Lượt ${passRef.current}: ${r.overall} điểm`);
          }
          resetRun(cfg.loop);
          clock.seek(cfg.loop.start - cfg.beatDur * cfg.beatsPerBar);
          scheduledUntilRef.current = clock.songTime();
          return;
        }
        if (!cfg.loop) {
          finish();
          return;
        }
      }

      // Chế độ chờ: dừng đồng hồ tại nhóm nốt tiếp theo cho đến khi nhấn đủ
      let waitingAt: number | null = null;
      if (cfg.mode === "wait" && !listenRef.current) {
        const wm = waitRef.current;
        const group = wm?.currentGroup;
        if (wm?.finished) {
          if (cfg.loop) {
            passRef.current += 1;
            setPassToast(`Hoàn thành lượt ${passRef.current}`);
            resetRun(cfg.loop);
            clock.seek(cfg.loop.start - cfg.beatDur * cfg.beatsPerBar);
            scheduledUntilRef.current = clock.songTime();
            return;
          }
          if (t >= cfg.songEnd) {
            finish();
            return;
          }
        } else if (group && t >= group.start) {
          clock.pause();
          clock.seek(group.start);
          t = group.start;
          waitingAt = group.start;
          // Nốt mẫu: phát nhỏ nốt cần bấm MỘT lần khi tới lượt nhóm này.
          if (cfg.playAlong && wm && cuedGroupRef.current !== wm.index) {
            cuedGroupRef.current = wm.index;
            for (const n of group.notes) playPracticeNote(cfg.instrument, n.midi, Math.min(0.8, n.duration / clock.tempo), 0, 0.45);
          }
        }
      } else {
        for (const n of scorerRef.current?.advance(t) ?? []) statusRef.current.set(n.id, "missed");
      }

      // Lên lịch âm thanh: đệm tự động + metronome (theo đồng hồ âm thanh, nhìn trước 150ms)
      if (clock.playing) {
        const from = scheduledUntilRef.current;
        let to = t + LOOKAHEAD_SCHEDULE * clock.tempo;
        const nextGroup = cfg.mode === "wait" && !listenRef.current ? waitRef.current?.currentGroup?.start : undefined;
        if (nextGroup !== undefined) to = Math.min(to, nextGroup);
        if (to > from) {
          const sampler = getPianoSampler();
          for (const n of cfg.autoNotes) {
            if (n.start >= from && n.start < to) sampler.play(n.midi, n.duration / clock.tempo, (n.start - t) / clock.tempo, n.velocity * 0.8);
          }
          // Phần của người học: Nghe mẫu thì phát đủ; chấm điểm + "Nghe nốt mẫu" thì phát nhỏ để người học chơi theo.
          const sample = listenRef.current ? 0.8 : cfg.playAlong && cfg.mode === "play" ? 0.45 : 0;
          if (sample > 0) {
            for (const n of cfg.practiceNotes) {
              if (n.start >= from && n.start < to) playPracticeNote(cfg.instrument, n.midi, n.duration / clock.tempo, (n.start - t) / clock.tempo, n.velocity * sample);
            }
          }
          if (cfg.metronomeOn || t < (cfg.loop?.start ?? 0)) {
            const firstBeat = Math.ceil(from / cfg.beatDur - 1e-9);
            for (let k = firstBeat; k * cfg.beatDur < to; k++) {
              const bt = k * cfg.beatDur;
              if (bt < from) continue;
              const accent = ((k % cfg.beatsPerBar) + cfg.beatsPerBar) % cfg.beatsPerBar === 0;
              getMetronome().click(accent, (bt - t) / clock.tempo);
            }
          }
          scheduledUntilRef.current = to;
        }
      } else if (waitingAt !== null) {
        scheduledUntilRef.current = waitingAt;
      }

      // Phím gợi ý
      const guide: Record<number, GuideKey> = {};
      if (cfg.mode === "wait") {
        const group = waitRef.current?.currentGroup;
        const pending = new Set(waitRef.current?.pendingMidis ?? []);
        if (group && group.start - t < 0.6) {
          for (const n of group.notes) {
            if (!pending.has(n.midi)) continue;
            const src = cfg.practiceNotes.find((x) => x.id === n.id);
            guide[n.midi] = { hand: src?.hand, finger: src?.finger };
          }
        }
      } else {
        for (const n of cfg.practiceNotes) {
          if (n.start > t + 0.12) break;
          if (n.start + 0.05 < t || statusRef.current.has(n.id)) continue;
          guide[n.midi] = { hand: n.hand, finger: n.finger };
        }
      }
      const sig = Object.entries(guide)
        .map(([m, g]) => `${m}${g.hand ?? ""}${g.finger ?? ""}`)
        .join(",");
      if (sig !== guideSigRef.current) {
        guideSigRef.current = sig;
        usePianoStore.getState().setGuide(guide);
      }

      // Chế độ chờ: nói thẳng còn thiếu nốt nào, kể cả khi nhóm có nhiều nốt phải nhấn cùng lúc. Tính riêng, KHÔNG dựa
      // vào phím gợi ý: phím chỉ sáng khi nhóm tới gần (0,6 s) nên chữ sẽ nhấp nháy mỗi khi bài chạy giữa hai nốt.
      const pendingNow = waitRef.current?.pendingMidis ?? [];
      const nextWait =
        cfg.mode === "wait" && !listenRef.current
          ? {
              index: waitRef.current?.index ?? -1,
              midis: pendingNow,
              // Nốt tay trái còn chờ (để nói "chỉ cần 1 nốt" khi bật hợp âm một chạm).
              left: (waitRef.current?.currentGroup?.notes ?? [])
                .filter((n) => pendingNow.includes(n.midi) && cfg.practiceNotes.find((x) => x.id === n.id)?.hand === "left")
                .map((n) => n.midi),
            }
          : { index: -1, midis: [], left: [] };
      const waitSig = `${nextWait.index}:${nextWait.midis.join(",")}:${nextWait.left.join(",")}`;
      if (waitSig !== waitSigRef.current) {
        waitSigRef.current = waitSig;
        setWaiting(nextWait);
      }

      // Làm tròn tới 0,1%: React bỏ qua setState khi giá trị không đổi, nên cả trang (camera, bàn phím, nốt rơi) không
      // còn render lại 60 lần mỗi giây chỉ để thanh tiến độ nhích vài pixel.
      setProgress(Math.round(Math.max(0, Math.min(1, t / cfg.songEnd)) * 1000) / 1000);
    };
    raf = requestAnimationFrame(loopFn);
    return () => cancelAnimationFrame(raf);
  }, [finish, resetRun]);

  /** Ngón camera nhận ra cho từng phím ở chế độ "Đàn thật" (nốt đến từ MIDI/micro nên tự nó không có ngón). */
  const camFingerRef = useRef(new Map<number, { finger: Finger; time: number }>());
  const onCameraAttribution = useCallback((a: { midi: number; finger: Finger; time: number }) => {
    camFingerRef.current.set(a.midi, { finger: a.finger, time: a.time });
  }, []);

  /** Nốt hợp âm một chạm đang kêu theo từng phím người học giữ (khóa `nguồn:midi`), để nhả cùng lúc. */
  const assistHeldRef = useRef(new Map<string, number[]>());

  const onNote = useCallback((ev: NoteInputEvent) => {
    if (ev.type === "noteoff") {
      const key = `${ev.source}:${ev.midi}`;
      const held = ev.assisted ? undefined : assistHeldRef.current.get(key);
      if (held) {
        assistHeldRef.current.delete(key);
        const bus = getInputBus();
        for (const m of held) bus.emit({ ...ev, midi: m, assisted: true });
      }
      return;
    }
    if (listenRef.current) return;
    const cfg = configRef.current;
    // Camera biết ngón nào vừa hạ qua vạch: dùng khác ngón gợi ý thì nhắc một dòng (không trừ điểm; độ chính xác nhận
    // ngón ở chế độ Trên không chưa đo với webcam trước mặt).
    const remindFinger = (want: Finger | null | undefined, got: Finger | undefined) => {
      if (want && got && want !== got) setFingerHint(`Bài gợi ý ngón ${want}, bạn vừa dùng ngón ${got}`);
    };
    if (!isMelodic(cfg.instrument)) return;
    // Chưa vào bài mà người học đã nhấn phím: khách báo 19.09.26 "bấm theo hướng dẫn nhưng chưa nhảy qua nốt tiếp theo"
    // - dòng nốt đang đứng yên ở nốt đầu vì bài CHƯA chạy, còn nút Bắt đầu thì ở tận thanh công cụ phía trên.
    // Chế độ chờ không phụ thuộc nhịp nên vào bài luôn; chế độ chấm điểm cần đếm vào nên chỉ nhắc.
    // Chơi xong rồi (đang xem bảng kết quả) thì KHÔNG tự chạy lại, chỉ nhắc: người học hay nghịch phím lúc xem điểm.
    if (phaseRef.current === "idle") {
      if (cfg.mode === "wait") void startRef.current(false);
      else setIdleHint(true);
      return;
    }
    if (phaseRef.current !== "playing") return;
    const clock = clockRef.current;
    const store = usePianoStore.getState();

    if (cfg.mode === "wait") {
      const wm = waitRef.current;
      if (!wm) return;
      if (ev.assisted) {
        // Nốt tự phát của hợp âm một chạm: qua nhóm nốt đang chờ, KHÔNG cộng vào số nốt đúng / sự kiện buổi tập.
        const r = wm.noteOn(ev.midi);
        if (r.kind !== "accepted") return;
        statusRef.current.set(r.note.id, "hit");
        store.setStatus(ev.midi, "hit");
        if (r.groupCompleted) {
          waitGroupErrorRef.current = false;
          if (!clock.playing) {
            scheduledUntilRef.current = clock.songTime();
            clock.play();
          }
        }
        return;
      }
      const handOf = (id: string) => cfg.practiceNotes.find((n) => n.id === id)?.hand;
      const assist = cfg.chordAssist ? leftChordAssist(wm.currentGroup, wm.pendingMidis, ev.midi, handOf) : [];
      const r = wm.noteOn(ev.midi);
      if (r.kind === "accepted" || r.kind === "wrong") waitSourcesRef.current.push(ev.source);
      if (r.kind === "accepted") {
        statusRef.current.set(r.note.id, "hit");
        store.setStatus(ev.midi, "hit");
        waitStatsRef.current.correct++;
        const src = cfg.practiceNotes.find((n) => n.id === r.note.id);
        if (src) {
          const cam = camFingerRef.current.get(ev.midi);
          const finger = ev.finger ?? (cam && Math.abs(cam.time - ev.time) <= 0.5 ? cam.finger : null);
          waitEventsRef.current.push(waitNoteEvent(src, ev.midi, clock.songTime(), !waitGroupErrorRef.current, finger));
          if (ev.source === "camera") remindFinger(src.finger, ev.finger);
        }
        if (r.groupCompleted) waitGroupErrorRef.current = false;
        // Nhóm nốt đã đủ → bài chạy tiếp
        if (r.groupCompleted && !clock.playing) {
          scheduledUntilRef.current = clock.songTime();
          clock.play();
        }
        if (assist.length > 0) {
          assistHeldRef.current.set(`${ev.source}:${ev.midi}`, assist);
          const bus = getInputBus();
          for (const m of assist) bus.emit({ ...ev, midi: m, hand: "left", finger: undefined, assisted: true });
        }
      } else if (r.kind === "wrong") {
        store.setStatus(ev.midi, "wrong");
        waitStatsRef.current.wrong++;
        waitGroupErrorRef.current = true;
      }
      return;
    }

    const songT = clock.toSongTime(ev.time);
    if (songT < (cfg.loop?.start ?? 0) - 0.3) return; // đang đếm nhịp vào
    const cam = camFingerRef.current.get(ev.midi);
    // Cửa sổ 0.5 s: camera trễ khoảng 200 ms so với khung hình (đo trên PianoVAM 2026-09-14).
    const detectedFinger = ev.finger ?? (cam && Math.abs(cam.time - ev.time) <= 0.5 ? cam.finger : undefined);
    playedRef.current.push({ midi: ev.midi, time: songT, velocity: ev.velocity, source: ev.source, detectedFinger });
    const r = scorerRef.current?.noteOn(ev.midi, songT);
    if (r?.kind === "hit") {
      statusRef.current.set(r.expected.id, "hit");
      store.setStatus(ev.midi, "hit");
      if (ev.source === "camera") remindFinger(cfg.practiceNotes.find((n) => n.id === r.expected.id)?.finger, ev.finger);
    } else {
      store.setStatus(ev.midi, "wrong");
    }
  }, []);

  // Đàn dân tộc: tiếng đàn do useInstrumentSound phát cho mọi nguồn; tắt tiếng piano để không kêu hai tiếng chồng nhau.
  const { audioReady, audioError } = usePianoEngine({ onNote, sound: folk === null });
  useInstrumentSound(folk);

  // Dọn dẹp khi rời trang
  useEffect(
    () => () => {
      getPianoSampler().releaseAll();
      usePianoStore.getState().clearAll();
    },
    [],
  );

  useEffect(() => {
    if (!fingerHint) return;
    const id = setTimeout(() => setFingerHint(null), 2500);
    return () => clearTimeout(id);
  }, [fingerHint]);

  useEffect(() => {
    if (!passToast) return;
    const id = setTimeout(() => setPassToast(null), 1800);
    return () => clearTimeout(id);
  }, [passToast]);

  const practiceBar = (b: WeakBar) => {
    setSummary(null);
    setLoop({ start: b.start, end: b.end });
    setTempo((v) => Math.max(0.5, Math.round((v - 0.1) * 100) / 100));
    setPhase("idle");
  };

  /** Bật lặp tại ô nhịp đang ở (lúc chưa chơi thì là ô nhịp 1, sau khi kết thúc là ô nhịp cuối). */
  const loopCurrentBar = () => {
    const bar = barIndexAt(Math.max(0, clockRef.current.songTime()), song.downbeats);
    setLoop(barRange(bar, song.downbeats, songEnd));
  };

  /** Lùi/tiến ô nhịp đang lặp, không phải chơi lại mới đổi được. */
  const shiftLoop = (delta: number) => {
    if (!loop) return;
    const bar = barIndexAt(loop.start, song.downbeats) + delta;
    const max = Math.max(0, song.downbeats.length - 1);
    setLoop(barRange(Math.min(Math.max(bar, 0), max), song.downbeats, songEnd));
  };

  const configLocked = phase === "playing" || phase === "paused";

  const cameraVisible = (instrument === "piano" || folk !== null) && showCamera;

  /*
    Chiều cao vùng nốt rơi tính theo màn hình còn lại, thay cho con số cố định 340 px.
    User gửi ảnh 2026-09-20: ở màn hình rộng, thanh công cụ và lời nhắc đẩy bàn phím xuống dưới mép màn hình,
    phải cuộn mới thấy phím. Đo cách nhau đúng bằng vị trí thật của khung sân khấu nên đúng ở mọi cỡ màn hình.
  */
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [fallHeight, setFallHeight] = useState(FALL_HEIGHT_DEFAULT);
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const tinh = () => {
      const top = el.getBoundingClientRect().top;
      const conLai = window.innerHeight - top - KEYBOARD_BLOCK_PX;
      setFallHeight(Math.round(Math.max(FALL_HEIGHT_MIN, Math.min(FALL_HEIGHT_MAX, conLai))));
    };
    // requestAnimationFrame: đo sau khi trình duyệt dựng xong, và không gọi setState thẳng trong effect.
    const raf = requestAnimationFrame(tinh);
    window.addEventListener("resize", tinh);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", tinh);
    };
  }, [cameraVisible, instrument]);

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-5 py-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/library" className="text-xs text-ink-muted hover:text-brand">
            <ArrowLeft className="mr-1 inline-block size-3.5 align-[-0.15em]" aria-hidden />
            Thư viện bài
          </Link>
          <h1 className="mt-1 font-display text-3xl font-medium tracking-tight text-ink">{song.meta.title}</h1>
          <p className="text-sm text-ink-muted">
            {/* Không có tên tác giả thì bỏ hẳn, không in dấu gạch */}
            {[song.meta.artist, `${Math.round(song.meta.bpm)} BPM`, song.meta.timeSignature.join("/"), song.meta.key].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex flex-wrap rounded-xl border border-line bg-surface-2 p-1">
            {(SHOW_GUITAR ? (["piano", "dan-tranh", "dan-nguyet", "guitar"] as const) : (["piano", "dan-tranh", "dan-nguyet"] as const)).map(
              (ins) => (
                <button
                  key={ins}
                  disabled={configLocked}
                  onClick={() => setInstrument(ins)}
                  className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition disabled:opacity-50 ${
                    instrument === ins ? "bg-brand text-white" : "text-ink hover:text-brand"
                  }`}
                >
                  {ins === "piano" ? (
                    <>
                      <Piano className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
                      Piano
                    </>
                  ) : ins === "guitar" ? (
                    <>
                      <Guitar className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
                      Guitar
                    </>
                  ) : ins === "dan-tranh" ? (
                    "Đàn tranh"
                  ) : (
                    "Đàn nguyệt"
                  )}
                </button>
              ),
            )}
          </div>
          {phase === "idle" || phase === "finished" ? (
            <>
              {isMelodic(instrument) && (
                <button
                  onClick={() => void start(true)}
                  disabled={preparing}
                  title="Máy chơi cả bài cho bạn nghe, nốt rơi và phím sáng theo; không chấm điểm"
                  className="rounded-full border border-line px-4 py-2.5 text-sm font-semibold hover:bg-surface-2 disabled:opacity-50"
                >
                  <Headphones className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
                  Nghe mẫu
                </button>
              )}
              <button
                onClick={() => void start(false)}
                disabled={preparing}
                className="rounded-full bg-mint hover:bg-mint-hover px-6 py-2.5 text-sm font-bold text-brand disabled:opacity-60"
              >
                <Play className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
                {preparing ? "Đang tải âm thanh…" : "Bắt đầu"}
              </button>
            </>
          ) : (
            <>
              <button onClick={togglePause} className="rounded-full bg-mint px-5 py-2.5 text-sm font-bold text-brand hover:bg-mint-hover">
                {phase === "playing" ? (
                  <>
                    <Pause className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
                    Tạm dừng
                  </>
                ) : (
                  <>
                    <Play className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
                    Tiếp tục
                  </>
                )}
              </button>
              <button onClick={stop} className="rounded-full border border-line px-4 py-2.5 text-sm font-semibold hover:bg-surface-2">
                <Square className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
                {listening ? "Dừng nghe" : "Kết thúc"}
              </button>
            </>
          )}
        </div>
      </div>

      {showPath && (
        <HandPathBar
          progress={pathProgress}
          current={handFilter}
          recommended={nextStep(pathProgress)}
          difficultyLabel={DIFFICULTY_LABEL[difficulty]}
          disabled={configLocked}
          onPick={setHandFilter}
        />
      )}

      <div className="card flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3 text-sm">
        {instrument === "piano" && (
          <>
            <Pill label="Độ khó">
              {availableDiffs.map((d) => (
                <Chip key={d} active={difficulty === d} disabled={configLocked} onClick={() => setDifficulty(d)}>
                  {DIFFICULTY_LABEL[d]}
                </Chip>
              ))}
            </Pill>
            <Pill label="Chế độ">
              <Chip active={mode === "wait"} disabled={configLocked} onClick={() => setMode("wait")}>
                Chờ nốt
              </Chip>
              <Chip active={mode === "play"} disabled={configLocked} onClick={() => setMode("play")}>
                Chấm điểm
              </Chip>
            </Pill>
            {!showPath && (
            <Pill label="Tay">
              {(["both", "right", "left"] as const).map((h) => (
                <Chip key={h} active={handFilter === h} disabled={configLocked} onClick={() => setHandFilter(h)}>
                  {h === "both" ? "Hai tay" : h === "right" ? "Phải" : "Trái"}
                </Chip>
              ))}
            </Pill>
            )}
            {mode === "wait" && handFilter !== "right" && (
              <span title="Tay trái chỉ cần nhấn 1 nốt trong hợp âm, các nốt còn lại tự kêu. Chỉ ở chế độ Chờ nốt; nốt tự kêu không tính là nốt đúng.">
                <Chip active={chordAssist} disabled={configLocked} onClick={() => setChordAssist(!chordAssist)}>
                  <Hand className="mr-1 inline-block size-3.5 align-[-0.15em]" aria-hidden />
                  Hợp âm một chạm
                </Chip>
              </span>
            )}
          </>
        )}
        <label className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">Tốc độ</span>
          <input type="range" min={0.5} max={1.2} step={0.05} value={tempo} onChange={(e) => setTempo(Number(e.target.value))} className="accent-brand" />
          <span className="w-12 tabular-nums">{Math.round(tempo * 100)}%</span>
        </label>
        {isMelodic(instrument) && (
          <Chip active={playAlong} onClick={() => setPlayAlong((v) => !v)}>
            <Music className="mr-1 inline-block size-3.5 align-[-0.15em]" aria-hidden />
            Nghe nốt mẫu
          </Chip>
        )}
        {instrument === "piano" && (
          <Chip active={showSheet} onClick={() => setShowSheet((v) => !v)}>
            <FileMusic className="mr-1 inline-block size-3.5 align-[-0.15em]" aria-hidden />
            Bản nhạc
          </Chip>
        )}
        <Chip active={metronomeOn} onClick={() => setMetronomeOn((v) => !v)}>
          <Drum className="mr-1 inline-block size-3.5 align-[-0.15em]" aria-hidden />
          Máy đếm nhịp
        </Chip>
        {/* Đàn tranh / đàn nguyệt: camera chỉ có chế độ "Trên không" (độ chính xác mới đo trên piano). */}
        <Chip
          active={showCamera}
          disabled={instrument === "guitar"}
          onClick={() => {
            const turningOn = !showCamera;
            setShowCamera(turningOn);
            // Khách báo 2026-10-22: chơi camera "cả hợp âm tay trái + nốt tay phải tùm lum". Bật camera với piano hai tay
            // thì chuyển sang tập tay phải, máy đệm tay trái; người học vẫn chọn lại "Hai tay" được ngay trên thanh công cụ.
            if (turningOn && instrument === "piano" && handFilter === "both" && !configLocked) {
              setHandFilter("right");
              toast.info("Camera bật: bạn tập tay phải, máy đệm tay trái. Chọn \"Hai tay\" ở mục Tay nếu muốn tự chơi cả hai.", 7000);
            }
          }}
        >
          <Camera className="mr-1 inline-block size-3.5 align-[-0.15em]" aria-hidden />
          Camera
        </Chip>
        {/* Đàn MIDI / micro: nốt vào bus chung và được chấm điểm như bấm phím */}
        <InputSourceButtons />
        <KeyHintsToggle />
        <div className="flex items-center gap-1.5">
          <Chip active={Boolean(loop)} disabled={configLocked} onClick={loopCurrentBar}>
            <Repeat className="mr-1 inline-block size-3.5 align-[-0.15em]" aria-hidden />
            {loop ? `Đang lặp ô nhịp ${barIndexAt(loop.start, song.downbeats) + 1}` : "Lặp ô nhịp hiện tại"}
          </Chip>
          {loop && (
            <>
              <button
                disabled={configLocked}
                onClick={() => shiftLoop(-1)}
                aria-label="Ô nhịp trước"
                className="rounded-full border border-line px-2 py-1 text-xs text-ink hover:bg-surface-2 disabled:opacity-40"
              >
                <ChevronLeft className="size-3.5" aria-hidden />
              </button>
              <button
                disabled={configLocked}
                onClick={() => shiftLoop(1)}
                aria-label="Ô nhịp sau"
                className="rounded-full border border-line px-2 py-1 text-xs text-ink hover:bg-surface-2 disabled:opacity-40"
              >
                <ChevronRight className="size-3.5" aria-hidden />
              </button>
              <button disabled={configLocked} onClick={() => setLoop(null)} className="text-xs text-ink-muted hover:text-brand disabled:opacity-40">
                Bỏ lặp
              </button>
            </>
          )}
        </div>
        {audioError ? (
          <span className="text-xs text-rose-700">Không bật được âm thanh: {audioError}</span>
        ) : (
          !audioReady && <span className="text-xs text-amber-700">Nhấn phím bất kỳ để bật âm thanh</span>
        )}
        <Link href="/play" className="text-xs text-ink-muted underline underline-offset-2 hover:text-ink" title="Đo độ trễ giữa lúc bạn nhấn và lúc máy nghe thấy, giúp chấm nhịp chính xác hơn">
          Hiệu chỉnh độ trễ
        </Link>
      </div>

      {/* Ẩn khi bật camera: camera cần video và bàn phím cùng nằm trong một màn hình. */}
      {instrument === "piano" && handFilter === "both" && !configLocked && !cameraVisible && (
        <TwoHandsHint onPickHand={setHandFilter} onWaitMode={() => setMode("wait")} />
      )}

      {instrument === "piano" && showSheet && <SheetView song={song} difficulty={difficulty} getSongTime={getSongTime} />}

      {/*
        Camera bật: đặt video CẠNH vùng nốt rơi + bàn phím (màn hình rộng) hoặc NGAY TRÊN (màn hình hẹp) để thấy tay mình và
        phím hướng dẫn cùng lúc. Trước 2026-09-19 camera nằm dưới bàn phím, khách phải cuộn nên không thấy cả hai.
      */}
      {/*
        Khách báo 2026-10-22 "camera hơi bé": cột camera rộng 26rem -> 30rem (lg) / 36rem (xl); thêm nút "Phóng to" đặt video
        lên TRÊN vùng nốt rơi với bề ngang tối đa 60rem (nhớ lựa chọn trên máy người dùng).
      */}
      <div
        className={
          cameraVisible
            ? cameraLarge
              ? "flex flex-col gap-4"
              : "grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,36rem)]"
            : "contents"
        }
      >
        {cameraVisible && (
          <div className={cameraLarge ? "mx-auto w-full max-w-5xl" : "lg:sticky lg:top-4 lg:order-2"}>
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                onClick={() => setCameraLarge(!cameraLarge)}
                aria-pressed={cameraLarge}
                className="btn-pill btn-outline px-3 py-1.5 text-xs"
              >
                {cameraLarge ? <Minimize2 className="size-3.5" aria-hidden /> : <Maximize2 className="size-3.5" aria-hidden />}
                {cameraLarge ? "Thu nhỏ camera" : "Phóng to camera"}
              </button>
            </div>
            <CameraPanel
              layout={practiceLayout}
              onAttribution={onCameraAttribution}
              compact
              allowedModes={folk ? ["air"] : undefined}
              instrumentName={inst?.spec.name}
              songMidis={folk ? undefined : cameraSongMidis}
            />
          </div>
        )}
        <div ref={stageRef} className="card relative overflow-hidden lg:order-1">
          <div className="h-1 w-full bg-surface-2">
            <div className="h-full bg-mint transition-[width] duration-100" style={{ width: `${progress * 100}%` }} />
          </div>
          {isMelodic(instrument) ? (
            <>
              <div className="relative px-3 pt-3 md:px-5">
                <FallingNotes
                  notes={instrument === "piano" ? allNotes : practiceNotes}
                  layout={practiceLayout}
                  showFinger={instrument === "piano"}
                  bendMidis={bendMidis}
                  getSongTime={() => clockRef.current.songTime()}
                  statusRef={statusRef}
                  downbeats={song.downbeats}
                  lookahead={3 * Math.max(0.6, tempo)}
                  // Cao bằng phần màn hình còn lại (xem `fallHeight`), để bàn phím luôn nằm trong tầm nhìn.
                  height={fallHeight}
                  dimHand={instrument !== "piano" || handFilter === "both" ? null : handFilter === "left" ? "right" : "left"}
                />
                {/*
                  Khách báo 19.09.26: "bấm theo hướng dẫn nhưng chưa nhảy qua các nốt tiếp theo" - thật ra bài chưa chạy, nút
                  Bắt đầu nằm trên thanh công cụ đã cuộn khỏi màn hình. Nay nút nằm ngay giữa vùng nốt rơi khi chưa vào bài.
                */}
                {(phase === "idle" || phase === "finished") && (
                  // Nền trắng mờ: chữ nằm đè lên các cột nốt đang rơi thì rất khó đọc (ảnh user gửi 2026-09-20).
                  <div
                    data-testid="learn-start-overlay"
                    className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center px-4"
                  >
                    <div className="flex max-w-md flex-col items-center gap-2.5 rounded-2xl border border-line bg-white/92 px-6 py-4 text-center shadow-xl backdrop-blur-sm">
                      <button
                        onClick={() => void start(false)}
                        disabled={preparing}
                        className="rounded-full bg-mint px-6 py-2.5 text-sm font-bold text-brand hover:bg-mint-hover disabled:opacity-60"
                      >
                        <Play className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
                        {preparing ? "Đang tải âm thanh…" : phase === "finished" ? "Chơi lại" : "Bắt đầu"}
                      </button>
                      {audioSlow ? (
                        <button
                          type="button"
                          onClick={() => skipAudioRef.current?.()}
                          className="rounded-full border border-line px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-2"
                        >
                          Mạng chậm, vào bài luôn (tiếng bật sau)
                        </button>
                      ) : null}
                      <p className="text-sm leading-relaxed text-ink">
                        {mode === "wait"
                          ? "Chế độ chờ: bấm Bắt đầu (hoặc nhấn một phím bất kỳ) rồi chơi. Bài chỉ chạy tiếp khi bạn nhấn đúng nốt, không giục nhịp."
                          : "Chế độ chấm điểm: bấm Bắt đầu, nghe một ô nhịp đếm vào rồi chơi theo nốt rơi. Mỗi nốt được chấm đúng/sai và lệch nhịp."}
                      </p>
                    </div>
                  </div>
                )}
              </div>
              <div className="px-3 pb-4 md:px-5">
                {instrument === "piano" || !inst || !lanes ? (
                  <PianoKeyboard lowMidi={layout.lowMidi} highMidi={layout.highMidi} height={170} />
                ) : (
                  <>
                    <InstrumentLaneStrip inst={inst} lanes={lanes} />
                    <div className="mt-4">
                      <InstrumentControls inst={inst} lanes={lanes} songMidis={melodyMidis} />
                    </div>
                  </>
                )}
              </div>
            </>
          ) : (
            <GuitarPanel
              events={guitarEvents}
              downbeats={song.downbeats}
              barDur={beatDur * beatsPerBar}
              getSongTime={() => clockRef.current.songTime()}
              playing={phase === "playing"}
            />
          )}
          {instrument === "piano" && handFilter === "left" && song.chords.length > 0 && (phase === "playing" || phase === "paused") && (
            <CurrentChordBadge chords={song.chords} getSongTime={getChordTime} />
          )}
          {passToast && (
            <div className="pointer-events-none absolute left-1/2 top-6 -translate-x-1/2 rounded-full bg-mint px-4 py-1.5 text-sm font-semibold text-brand shadow-lg">
              {passToast}
            </div>
          )}
          {idleHint && phase !== "playing" && (
            <div
              data-testid="learn-idle-hint"
              className="pointer-events-none absolute inset-x-0 top-4 mx-auto w-fit rounded-lg bg-amber-300 px-3 py-1.5 text-sm font-semibold text-stone-950"
            >
              Bài chưa chạy: bấm Bắt đầu trước rồi mới chơi.
            </div>
          )}
          {/* Đang chờ nốt: nói thẳng còn thiếu nốt nào và bấm phím máy tính nào, kể cả khi phải nhấn nhiều nốt cùng lúc. */}
          {phase === "playing" && mode === "wait" && !listening && waiting.midis.length > 0 && (
            <div
              data-testid="learn-waiting"
              data-group={waiting.index}
              className="pointer-events-none absolute inset-x-0 top-3 mx-auto w-fit max-w-full rounded-full bg-mint px-3 py-1.5 text-center text-sm font-semibold text-brand"
            >
              {waiting.midis.length > 1 ? `Nhấn cùng lúc ${waiting.midis.length} nốt: ` : "Đang chờ bạn nhấn: "}
              {waiting.midis
                .map((m) => {
                  const key = folk ? null : pianoKeyLabel(m, layout.lowMidi);
                  return key ? `${formatNoteLabel(m, "both")} (phím ${key})` : formatNoteLabel(m, "both");
                })
                .join(" + ")}
              {chordAssist && handFilter !== "right" && waiting.left.length > 1 && (
                <span className="block text-xs font-medium text-white/85">Tay trái: nhấn 1 nốt bất kỳ trong hợp âm là đủ</span>
              )}
            </div>
          )}
          {fingerHint && (
            <div
              data-testid="learn-finger-hint"
              className="pointer-events-none absolute inset-x-0 top-16 mx-auto w-fit max-w-full rounded-lg bg-amber-300 px-3 py-1 text-center text-xs font-semibold text-stone-950"
            >
              {fingerHint}
            </div>
          )}
        </div>

      </div>

      <AnimatePresence>
        {summary && (
          <ResultsDialog
            summary={summary}
            saveState={saveState}
            saveMessage={saveMessage}
            onRetry={() => void start(false)}
            onPracticeBar={practiceBar}
            onClose={() => setSummary(null)}
            feedback={feedbackContext ?? undefined}
            path={pathOutcome ?? undefined}
            onGoStep={(h) => {
              setHandFilter(h);
              setSummary(null);
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

function Pill({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">{label}</span>
      <div className="flex gap-1">{children}</div>
    </div>
  );
}

function Chip({ active, disabled, onClick, children }: { active: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
        active ? "bg-brand text-white" : "border border-line text-ink hover:bg-surface-2"
      }`}
    >
      {children}
    </button>
  );
}
