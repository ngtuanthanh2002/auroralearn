import type { AuthUser } from "./auth";
import { apiFetch } from "./client";
import type { GameChart, Tap } from "@/lib/game/chart";

/** Theo server/app/routers/game.py. Mọi endpoint đều cần đăng nhập. */
export interface LeaderboardRow {
  rank: number;
  userId: number;
  nickname: string;
  score: number;
  maxCombo: number;
  accuracy: number;
  /** Độ lệch trung bình (ms), tiêu chí phụ khi bằng điểm; null với lượt chơi cũ. */
  meanErrorMs: number | null;
  createdAt: string;
}

export interface LeaderboardData {
  rows: LeaderboardRow[];
  players: number;
  me: { rank: number; score: number } | null;
}

export interface Attempts {
  max: number;
  used: number;
  remaining: number;
  /** `score` null: lượt đã bắt đầu nhưng không có kết quả. */
  items: { no: number; score: number | null }[];
}

export interface GameState {
  chart: GameChart;
  attempts: Attempts;
  leaderboard: LeaderboardData;
}

export interface StartedAttempt {
  attemptId: number;
  no: number;
  attempts: Attempts;
}

export interface SubmitResult {
  id: number;
  score: number;
  maxCombo: number;
  perfect: number;
  good: number;
  miss: number;
  extra: number;
  accuracy: number;
  meanErrorMs: number | null;
  maxScore: number;
  rank: number;
  players: number;
  attempts: Attempts;
  leaderboard: LeaderboardData;
}

export const getGameState = () => apiFetch<GameState>("/game/state");

export const startAttempt = () => apiFetch<StartedAttempt>("/game/attempts", { method: "POST" });

export const submitScore = (attemptId: number, taps: Tap[]) =>
  apiFetch<SubmitResult>("/game/scores", {
    method: "POST",
    body: JSON.stringify({ attemptId, taps: taps.map((t) => ({ lane: t.lane, t: Math.round(t.t * 1000) / 1000 })) }),
  });

export const setNickname = (nickname: string) =>
  apiFetch<AuthUser>("/game/nickname", { method: "PUT", body: JSON.stringify({ nickname }) });

/** Chỉ admin: file Excel mọi người chơi kèm email (tải bằng downloadFile để gửi token). */
export const playersXlsxPath = "/game/admin/players.xlsx";
