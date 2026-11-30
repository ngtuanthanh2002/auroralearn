"use client";

import { Loader2, Play } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ExportPlayers } from "@/components/game/ExportPlayers";
import { Leaderboard } from "@/components/game/Leaderboard";
import { NicknameForm } from "@/components/game/NicknameForm";
import { PageHero, PAGE_WIDTH } from "@/components/layout/PageHero";
import { SignInRequired } from "@/components/layout/SignInRequired";
import { useAuth } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/client";
import { getGameState, startAttempt, submitScore, type Attempts, type GameState, type LeaderboardData, type SubmitResult } from "@/lib/api/game";
import { getPianoSampler, prefetchPianoSamples } from "@/lib/audio/pianoSampler";
import { GOOD_SEC, LANES, LiveScorer, accuracyOf, type ScoreState, type Tap } from "@/lib/game/chart";
import { drawScene, emptyEffects, makeSprites, type Effects, type Sprites } from "@/lib/game/render";
import { PAGE_HERO } from "@/lib/pageHeroes";
import { loadLatencyOffset } from "@/lib/practice/latencyStore";
import { toast } from "@/lib/state/toastStore";

/**
 * Mini game: một bài (Happy Birthday), một cấp độ, mỗi tài khoản 1 lượt (khách đổi từ 2 lượt ngày 2026-11-09).
 *
 * - Chưa đăng nhập: không có gì để chơi, kể cả chơi thử; API cũng trả 401.
 * - Lượt được tính ngay khi bấm Bắt đầu, nên không có nút Dừng và rời trang lúc đang chơi thì được cảnh báo.
 * - Đồng hồ của game là `performance.now()` với mốc `t0`, KHÔNG phải đồng hồ âm thanh: đo 2026-11-07 trên Chrome
 *   headless, `AudioContext.currentTime` chỉ tiến 1,38 giây mỗi 2 giây thật (không có thiết bị ra âm thanh), và khi
 *   trình duyệt không cho bật âm thanh thì nó đứng yên; game vẫn phải chơi được. Tiếng đàn lên lịch từng nốt trước
 *   0,3 giây theo độ trễ so với lúc gọi.
 * - Chấm: `LiveScorer` (bản sao thuật toán máy chủ) cho hiệu ứng tức thì; hết bài gửi danh sách lần bấm lên
 *   `POST /game/scores`, máy chủ chấm lại và trả hạng. Điểm ở bảng kết quả là điểm MÁY CHỦ trả về.
 */

const LEAD_IN_SEC = 3;
const END_PAD_SEC = 1.5;
const SCHEDULE_AHEAD_SEC = 0.3;
const MAX_DPR = 2;
const KEY_TO_LANE: Record<string, number> = {
  ArrowLeft: 0,
  ArrowDown: 1,
  ArrowUp: 2,
  ArrowRight: 3,
  KeyD: 0,
  KeyF: 1,
  KeyJ: 2,
  KeyK: 3,
};
const LANE_LABELS = ["Trái", "Xuống", "Lên", "Phải"];

type Phase = "loading" | "idle" | "starting" | "playing" | "finished";
type SubmitState = "idle" | "sending" | "done" | "error";

const vn = (n: number) => n.toLocaleString("vi-VN");

export default function GameClient() {
  const { user } = useAuth();
  const hero = PAGE_HERO.game;
  if (!user) {
    return (
      <SignInRequired
        title={hero.title}
        subtitle={hero.subtitle}
        reason="Mini game chỉ dành cho tài khoản đã đăng nhập. Mỗi tài khoản có 1 lượt chơi, điểm được ghi lên bảng xếp hạng."
        next="/game"
      />
    );
  }
  return (
    <>
      <PageHero {...hero} />
      <GameScreen key={user.id} nickname={user.nickname ?? null} isAdmin={user.isAdmin} />
    </>
  );
}

function GameScreen({ nickname, isAdmin }: { nickname: string | null; isAdmin: boolean }) {
  const [state, setState] = useState<GameState | null>(null);
  const [attempts, setAttempts] = useState<Attempts | null>(null);
  const [board, setBoard] = useState<LeaderboardData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [audioMessage, setAudioMessage] = useState<string | null>(null);
  const [currentNo, setCurrentNo] = useState<number | null>(null);
  const [local, setLocal] = useState<(ScoreState & { accuracy: number }) | null>(null);
  const [server, setServer] = useState<SubmitResult | null>(null);
  const [submitState, setSubmitState] = useState<SubmitState>("idle");
  const [submitError, setSubmitError] = useState<string | null>(null);

  const chart = state?.chart ?? null;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const spritesRef = useRef<Sprites | null>(null);
  const scorerRef = useRef<LiveScorer | null>(null);
  const tapsRef = useRef<Tap[]>([]);
  const attemptRef = useRef<number | null>(null);
  const t0Ref = useRef(0);
  const scheduledRef = useRef(0);
  const rafRef = useRef(0);
  const effectsRef = useRef<Effects>(emptyEffects());
  const latencyRef = useRef(0);
  const phaseRef = useRef<Phase>("loading");
  const loopRef = useRef<() => void>(() => {});
  const chartRef = useRef(chart);
  useEffect(() => {
    phaseRef.current = phase;
    chartRef.current = chart;
  }, [phase, chart]);

  useEffect(() => {
    let alive = true;
    prefetchPianoSamples();
    latencyRef.current = loadLatencyOffset();
    getGameState()
      .then((s) => {
        if (!alive) return;
        setState(s);
        setAttempts(s.attempts);
        setBoard(s.leaderboard);
        setPhase("idle");
      })
      .catch((e: unknown) => alive && setLoadError(e instanceof Error ? e.message : "Không tải được trò chơi"));
    return () => {
      alive = false;
    };
  }, []);

  const songTime = useCallback(() => (performance.now() - t0Ref.current) / 1000, []);

  const paint = useCallback((now: number | null) => {
    const canvas = canvasRef.current;
    const sprites = spritesRef.current;
    const c = chartRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !sprites || !ctx) return;
    drawScene({
      ctx,
      W: canvas.width / sprites.dpr,
      H: canvas.height / sprites.dpr,
      sprites,
      now,
      wallSec: performance.now() / 1000,
      notes: c?.notes ?? [],
      scorer: scorerRef.current,
      effects: effectsRef.current,
      easySec: c?.easySec ?? 0,
      durationSec: c?.durationSec ?? 1,
    });
  }, []);

  const send = useCallback(() => {
    const attemptId = attemptRef.current;
    if (attemptId === null) return;
    setSubmitState("sending");
    setSubmitError(null);
    submitScore(attemptId, tapsRef.current)
      .then((r) => {
        setServer(r);
        setAttempts(r.attempts);
        setBoard(r.leaderboard);
        setSubmitState("done");
        toast.success(`Đã ghi ${vn(r.score)} điểm, hạng ${r.rank}`);
      })
      .catch((e: unknown) => {
        setSubmitState("error");
        setSubmitError(e instanceof ApiError ? e.message : "Không gửi được kết quả");
      });
  }, []);

  const finish = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    const scorer = scorerRef.current;
    if (!scorer) return;
    scorer.advance(Number.POSITIVE_INFINITY);
    setLocal({ ...scorer.state, accuracy: scorer.accuracy });
    setCurrentNo(null);
    setPhase("finished");
    phaseRef.current = "finished";
    getPianoSampler().releaseAll();
    paint(null);
    send();
  }, [paint, send]);

  // Mỗi khung hình: lên lịch tiếng đàn, đánh dấu trượt, vẽ, kết thúc.
  const loop = useCallback(() => {
    const scorer = scorerRef.current;
    if (!scorer || !chart) return;
    const now = songTime();
    const sampler = getPianoSampler();
    while (scheduledRef.current < chart.sound.length && chart.sound[scheduledRef.current].t <= now + SCHEDULE_AHEAD_SEC) {
      const n = chart.sound[scheduledRef.current++];
      sampler.play(n.midi, n.duration, Math.max(0, n.t - now), n.velocity);
    }
    if (scorer.advance(now).length > 0) effectsRef.current.judgement = { kind: "miss", at: now };
    paint(now);
    if (now > chart.durationSec + END_PAD_SEC) {
      finish();
      return;
    }
    rafRef.current = requestAnimationFrame(() => loopRef.current());
  }, [chart, songTime, paint, finish]);
  useEffect(() => {
    loopRef.current = loop;
  }, [loop]);

  const start = useCallback(async () => {
    if (!chart) return;
    setPhase("starting");
    setStartError(null);
    setAudioMessage(null);
    // Tải tiếng đàn TRƯỚC khi lấy lượt: mạng chậm không làm mất lượt.
    const sampler = getPianoSampler();
    const res = await sampler.init();
    if (res.loaded === 0) setAudioMessage(res.error ? `Không có tiếng đàn: ${res.error}. Vẫn chơi được.` : "Không có tiếng đàn. Vẫn chơi được.");
    let attempt;
    try {
      attempt = await startAttempt();
    } catch (e) {
      setStartError(e instanceof Error ? e.message : "Không bắt đầu được lượt chơi");
      setPhase("idle");
      return;
    }
    attemptRef.current = attempt.attemptId;
    setAttempts(attempt.attempts);
    setCurrentNo(attempt.no);
    scorerRef.current = new LiveScorer(chart.notes);
    tapsRef.current = [];
    scheduledRef.current = 0;
    effectsRef.current = emptyEffects();
    setServer(null);
    setLocal(null);
    setSubmitState("idle");
    setSubmitError(null);
    wrapRef.current?.scrollIntoView({ block: "end" });
    t0Ref.current = performance.now() + LEAD_IN_SEC * 1000;
    // Chỉ cho E2E (tools/camera-eval/game-test.js): mốc thời gian để test bấm phím đúng lúc; người dùng thường không có.
    (window as unknown as { __PIANOAI_GAME__?: unknown }).__PIANOAI_GAME__ = { t0: performance.timeOrigin + t0Ref.current, taps: tapsRef.current, no: attempt.no };
    setPhase("playing");
    phaseRef.current = "playing";
    rafRef.current = requestAnimationFrame(() => loopRef.current());
  }, [chart]);

  const press = useCallback(
    (lane: number) => {
      const scorer = scorerRef.current;
      if (phaseRef.current !== "playing" || !scorer) return;
      const t = songTime() - latencyRef.current;
      effectsRef.current.lanePressed[lane] = t;
      if (t < -GOOD_SEC) return; // đang đếm ngược
      tapsRef.current.push({ t, lane });
      const r = scorer.tap(t, lane);
      effectsRef.current.judgement = { kind: r.judgement, at: t };
      if (r.index >= 0) effectsRef.current.laneHit[lane] = t;
    },
    [songTime],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.repeat || phaseRef.current !== "playing") return; // ngoài lượt chơi, phím mũi tên vẫn cuộn trang bình thường
      const lane = KEY_TO_LANE[e.code];
      if (lane === undefined) return;
      e.preventDefault();
      press(lane);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press]);

  // Khung dọc, vừa màn hình dưới header dính (72 px). Chỉ vẽ lại sprite khi kích thước thực sự đổi.
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      const w = wrap.clientWidth;
      const h = Math.max(420, Math.min(760, window.innerHeight - 104));
      const pxW = Math.round(w * dpr);
      const pxH = Math.round(h * dpr);
      if (w === 0 || (canvas.width === pxW && canvas.height === pxH)) return;
      canvas.width = pxW;
      canvas.height = pxH;
      canvas.style.height = `${h}px`;
      spritesRef.current = makeSprites(w, dpr);
      if (phaseRef.current !== "playing") paint(null);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    window.addEventListener("resize", resize);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, [paint]);

  useEffect(() => {
    if (phase !== "playing") paint(null);
  }, [phase, state, paint]);

  // Lượt đang chơi mà đóng hoặc tải lại trang là mất lượt: để trình duyệt hỏi lại. Trợ lý chat ẩn trong lúc chơi (globals.css).
  useEffect(() => {
    if (phase !== "playing") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    document.documentElement.dataset.gamePlaying = "on";
    return () => {
      window.removeEventListener("beforeunload", warn);
      delete document.documentElement.dataset.gamePlaying;
    };
  }, [phase]);

  useEffect(
    () => () => {
      cancelAnimationFrame(rafRef.current);
      getPianoSampler().releaseAll();
    },
    [],
  );

  const remaining = attempts?.remaining ?? 0;
  const maxAttempts = attempts?.max ?? 1;
  const width = PAGE_HERO.game.width;
  const showOverlay = phase !== "playing";
  const scoreShown = server ?? local;

  const startButton = (
    <button type="button" onClick={start} className="btn-pill btn-mint text-base" data-testid="game-start">
      <Play className="size-5" aria-hidden />
      Bắt đầu chơi
    </button>
  );

  return (
    <div className={`mx-auto w-full ${PAGE_WIDTH[width]} px-4 py-6 sm:px-5`}>
      {loadError && (
        <div className="card mb-5 p-5 text-sm text-wrong" role="alert">
          {loadError}
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0">
          <div ref={wrapRef} className="relative mx-auto max-w-[30rem] scroll-mb-4 overflow-hidden rounded-2xl bg-stage shadow-lg">
            <canvas ref={canvasRef} className="block w-full" aria-label="Khung chơi: mũi tên rơi xuống bốn vòng bấm" />

            {/* Chạm bất kỳ đâu trong làn là bấm làn đó; nhiều ngón cùng lúc được vì mỗi làn là một nút riêng. */}
            {phase === "playing" && (
              <div className="absolute inset-0 grid touch-none grid-cols-4" role="group" aria-label="Bốn làn bấm">
                {Array.from({ length: LANES }, (_, lane) => (
                  <button
                    key={lane}
                    type="button"
                    tabIndex={-1}
                    aria-label={LANE_LABELS[lane]}
                    data-testid={`lane-${lane}`}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      press(lane);
                    }}
                    className="touch-none select-none bg-transparent outline-none [-webkit-tap-highlight-color:transparent]"
                  />
                ))}
              </div>
            )}

            {showOverlay && !loadError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-stage/70 px-5 text-center text-on-stage">
                {phase === "loading" && (
                  <p className="flex items-center gap-2 text-sm font-semibold" role="status">
                    <Loader2 className="size-5 animate-spin" aria-hidden /> Đang tải trò chơi...
                  </p>
                )}
                {phase === "starting" && (
                  <p className="flex items-center gap-2 text-sm font-semibold" role="status">
                    <Loader2 className="size-5 animate-spin" aria-hidden /> Đang tải tiếng đàn...
                  </p>
                )}

                {phase === "idle" && chart && !nickname && (
                  <div className="w-full max-w-sm rounded-xl bg-surface p-4 text-left">
                    <p className="mb-3 text-sm text-ink">Đặt biệt danh trước khi chơi. Điểm của bạn hiện trên bảng xếp hạng bằng tên này.</p>
                    <NicknameForm />
                  </div>
                )}

                {phase === "idle" && chart && nickname && remaining > 0 && (
                  <>
                    <h2 className="font-display text-2xl text-white">{chart.title}</h2>
                    <p className="text-sm text-on-stage-muted">
                      {chart.count} mũi tên · 15 giây đầu dễ, sau đó nhanh dần
                    </p>
                    {startButton}
                    <p className="max-w-xs text-xs leading-relaxed text-on-stage-muted">
                      Bạn chỉ có {remaining} lượt. Bấm là tính lượt, thoát hoặc tải lại trang giữa chừng vẫn mất lượt.
                    </p>
                  </>
                )}

                {phase === "idle" && chart && nickname && remaining === 0 && (
                  <>
                    <h2 className="font-display text-xl text-white">Bạn đã dùng hết lượt chơi</h2>
                    <p className="text-sm text-on-stage-muted">
                      {board?.me ? `Điểm của bạn: ${vn(board.me.score)}, hạng ${board.me.rank} trên ${board.players} người chơi.` : "Chưa có điểm nào được ghi."}
                    </p>
                  </>
                )}

                {phase === "finished" && scoreShown && chart && (
                  <section className="w-full max-w-sm" aria-labelledby="result-title" data-testid="game-result">
                    <h2 id="result-title" className="font-display text-lg text-white">
                      Kết quả của bạn
                    </h2>
                    <p className="font-display mt-1 text-4xl text-white">{vn(scoreShown.score)}</p>
                    <p className="text-xs text-on-stage-muted">tối đa {vn(chart.maxScore)} điểm</p>
                    <dl className="mt-4 grid grid-cols-3 gap-2 text-sm">
                      {(
                        [
                          ["Chuẩn", scoreShown.perfect],
                          ["Tốt", scoreShown.good],
                          ["Trượt", scoreShown.miss],
                          ["Bấm thừa", scoreShown.extra],
                          ["Combo", scoreShown.maxCombo],
                          ["Chính xác", `${Math.round((server?.accuracy ?? accuracyOf(scoreShown, chart.count)) * 100)}%`],
                        ] as [string, number | string][]
                      ).map(([label, value]) => (
                        <div key={label} className="rounded-lg bg-white/10 px-2 py-1.5">
                          <dt className="text-xs text-on-stage-muted">{label}</dt>
                          <dd className="font-semibold text-white">{value}</dd>
                        </div>
                      ))}
                    </dl>
                    <div className="mt-4 text-sm">
                      {submitState === "sending" && (
                        <p className="flex items-center justify-center gap-2 text-on-stage-muted" role="status">
                          <Loader2 className="size-4 animate-spin" aria-hidden /> Đang ghi điểm...
                        </p>
                      )}
                      {submitState === "done" && server && (
                        <p className="text-white">
                          Hạng <strong>{server.rank}</strong> trên {server.players} người chơi.
                          {server.meanErrorMs !== null && ` Độ lệch trung bình ${server.meanErrorMs.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ms.`}
                        </p>
                      )}
                      {submitState === "error" && (
                        <div className="flex flex-col items-center gap-2">
                          <p className="text-[#ff9b9b]" role="alert">
                            {submitError}
                          </p>
                          <button type="button" onClick={send} className="btn-pill btn-outline-light">
                            Gửi lại kết quả
                          </button>
                        </div>
                      )}
                    </div>
                    {submitState === "done" && <p className="mt-4 text-sm text-on-stage-muted">Bạn đã dùng hết lượt chơi.</p>}
                  </section>
                )}

                {startError && (
                  <p className="text-sm text-[#ff9b9b]" role="alert">
                    {startError}
                  </p>
                )}
              </div>
            )}
          </div>
          {audioMessage && <p className="mt-2 text-center text-xs text-ink-muted">{audioMessage}</p>}
        </div>

        <aside className="flex flex-col gap-4">
          {attempts && (
            <section className="card p-5" aria-labelledby="attempts-title">
              <h2 id="attempts-title" className="font-display mb-2 text-lg">
                Lượt chơi của bạn
              </h2>
              <ul className="divide-y divide-line text-sm">
                {Array.from({ length: maxAttempts }, (_, i) => {
                  const item = attempts.items.find((a) => a.no === i + 1);
                  const text = !item ? "Chưa chơi" : item.score !== null ? `${vn(item.score)} điểm` : currentNo === item.no ? "Đang chơi" : phase === "finished" && attempts.used === item.no ? "Đang ghi..." : "Bỏ dở";
                  return (
                    <li key={i} className="flex items-center justify-between py-2">
                      <span className="text-ink-muted">Lượt {i + 1}</span>
                      <span className="font-semibold text-ink">{text}</span>
                    </li>
                  );
                })}
              </ul>
              {nickname && (
                <details className="mt-3 text-sm text-ink">
                  <summary className="cursor-pointer font-semibold text-brand">Biệt danh: {nickname} (đổi)</summary>
                  <div className="mt-3">
                    <NicknameForm current={nickname} />
                  </div>
                </details>
              )}
            </section>
          )}
          {isAdmin && board && <ExportPlayers players={board.players} />}
          {board && <Leaderboard data={board} />}
          <section className="card p-5 text-sm text-ink-muted">
            <h2 className="font-display mb-2 text-base text-ink">Cách chơi</h2>
            <ul className="list-disc space-y-1 pl-4">
              <li>Khi mũi tên chạm vòng tròn, bấm phím mũi tên tương ứng (hoặc D F J K). Điện thoại: chạm vào làn.</li>
              <li>Chuẩn (lệch dưới 0,06 giây): 100 điểm. Tốt (dưới 0,14 giây): 60 điểm.</li>
              <li>Đúng liên tiếp được nhân combo, tối đa gấp đôi từ combo 50.</li>
              <li>Bấm thừa mất combo và bị trừ 20 điểm.</li>
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
