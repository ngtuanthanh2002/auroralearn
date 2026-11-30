/**
 * Đồ họa mini game, vẽ hoàn toàn bằng Canvas (khách 2026-11-08: mũi tên to nhiều màu, vòng bấm tròn ở đáy khung, nền đơn
 * giản có nốt nhạc, không nhân vật). Hình do Aurora tự vẽ bằng code, không dùng ảnh của game khác.
 *
 * Mũi tên và vòng bấm được vẽ sẵn thành ảnh (sprite) khi đổi kích thước khung, mỗi khung hình chỉ `drawImage`.
 */

import { GOOD_SEC, LANES, type GameArrow, type Judgement, type LiveScorer } from "./chart";

interface LaneStyle {
  fill: string;
  light: string;
  dark: string;
}

/** 0 trái, 1 xuống, 2 lên, 3 phải. */
export const LANE_STYLES: LaneStyle[] = [
  { fill: "#e23fd0", light: "#ff9cf0", dark: "#6d1270" },
  { fill: "#1fb6f2", light: "#a3ecff", dark: "#0a4a86" },
  { fill: "#2bd65c", light: "#b4f7c4", dark: "#0c6a2d" },
  { fill: "#f23e43", light: "#ffb3ab", dark: "#86141f" },
];
const LANE_ANGLE = [-Math.PI / 2, Math.PI, 0, Math.PI / 2];
const MISSED: LaneStyle = { fill: "#64708a", light: "#8d97ad", dark: "#2c3348" };

const JUDGE_LABEL: Record<Judgement, string> = { perfect: "Chuẩn", good: "Tốt", miss: "Trượt", extra: "Bấm thừa" };
const JUDGE_COLOR: Record<Judgement, string> = { perfect: "#17e0bc", good: "#fbbf24", miss: "#ff6b6b", extra: "#cbd5e1" };
const FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";
const MISS_FADE_SEC = 0.4;

export interface Sprites {
  dpr: number;
  arrowSize: number;
  receptorR: number;
  arrows: HTMLCanvasElement[];
  missed: HTMLCanvasElement[];
  receptors: HTMLCanvasElement[];
  receptorsLit: HTMLCanvasElement[];
}

export interface Effects {
  /** Lần bấm gần nhất mỗi làn (thời điểm bài), để vòng bấm sáng lên. */
  lanePressed: number[];
  /** Lần trúng gần nhất mỗi làn, để vẽ vòng tỏa. */
  laneHit: number[];
  judgement: { kind: Judgement; at: number } | null;
}

export const emptyEffects = (): Effects => ({ lanePressed: [-9, -9, -9, -9], laneHit: [-9, -9, -9, -9], judgement: null });

/** Mũi tên chỉ lên, tọa độ trong khoảng -1..1. */
function arrowPath(ctx: CanvasRenderingContext2D) {
  ctx.beginPath();
  ctx.moveTo(0, -1);
  ctx.lineTo(0.95, -0.02);
  ctx.lineTo(0.44, -0.02);
  ctx.lineTo(0.44, 0.86);
  ctx.lineTo(-0.44, 0.86);
  ctx.lineTo(-0.44, -0.02);
  ctx.lineTo(-0.95, -0.02);
  ctx.closePath();
}

function newSprite(cssSize: number, dpr: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = c.height = Math.ceil(cssSize * dpr);
  const ctx = c.getContext("2d") as CanvasRenderingContext2D;
  ctx.scale(dpr, dpr);
  ctx.translate(cssSize / 2, cssSize / 2);
  return [c, ctx];
}

function makeArrow(size: number, lane: number, style: LaneStyle, dpr: number): HTMLCanvasElement {
  const box = size * 1.3;
  const [c, ctx] = newSprite(box, dpr);
  const k = size / 2.2;
  ctx.rotate(LANE_ANGLE[lane]);
  ctx.scale(k, k);
  ctx.lineJoin = "round";
  arrowPath(ctx);
  ctx.strokeStyle = style.dark;
  ctx.lineWidth = 0.34;
  ctx.stroke();
  const g = ctx.createLinearGradient(0, -1, 0, 0.9);
  g.addColorStop(0, style.light);
  g.addColorStop(0.55, style.fill);
  g.addColorStop(1, style.fill);
  arrowPath(ctx);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = g;
  ctx.lineWidth = 0.12;
  ctx.stroke();
  return c;
}

function makeReceptor(r: number, lane: number, lit: boolean, dpr: number): HTMLCanvasElement {
  const style = LANE_STYLES[lane];
  const box = r * 2.7;
  const [c, ctx] = newSprite(box, dpr);
  if (lit) {
    ctx.shadowColor = style.fill;
    ctx.shadowBlur = r * 0.5;
  }
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = lit ? style.fill : "rgba(14, 20, 58, 0.82)";
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = r * 0.13;
  ctx.strokeStyle = lit ? "#ffffff" : style.fill;
  ctx.stroke();
  const k = r * 0.56;
  ctx.rotate(LANE_ANGLE[lane]);
  ctx.scale(k, k);
  ctx.lineJoin = "round";
  arrowPath(ctx);
  ctx.fillStyle = lit ? "#ffffff" : "#c3cbe0";
  ctx.fill();
  ctx.strokeStyle = ctx.fillStyle;
  ctx.lineWidth = 0.14;
  ctx.stroke();
  return c;
}

export function makeSprites(W: number, dpr: number): Sprites {
  const laneW = W / LANES;
  const arrowSize = Math.min(laneW * 0.86, 92);
  const receptorR = Math.min(laneW * 0.44, 48);
  const lanes = Array.from({ length: LANES }, (_, i) => i);
  return {
    dpr,
    arrowSize,
    receptorR,
    arrows: lanes.map((l) => makeArrow(arrowSize, l, LANE_STYLES[l], dpr)),
    missed: lanes.map((l) => makeArrow(arrowSize, l, MISSED, dpr)),
    receptors: lanes.map((l) => makeReceptor(receptorR, l, false, dpr)),
    receptorsLit: lanes.map((l) => makeReceptor(receptorR, l, true, dpr)),
  };
}

function blit(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, dpr: number, x: number, y: number, scale = 1) {
  const s = (img.width / dpr) * scale;
  ctx.drawImage(img, x - s / 2, y - s / 2, s, s);
}

/** Nốt nhạc nền: vị trí cố định theo bảng để trang nào cũng giống nhau. */
const BG_NOTES: { x: number; y: number; s: number; v: number; beamed: boolean }[] = [
  { x: 0.1, y: 0.08, s: 15, v: 0.016, beamed: false },
  { x: 0.72, y: 0.14, s: 20, v: 0.022, beamed: true },
  { x: 0.34, y: 0.27, s: 13, v: 0.014, beamed: false },
  { x: 0.9, y: 0.36, s: 16, v: 0.019, beamed: false },
  { x: 0.16, y: 0.46, s: 21, v: 0.024, beamed: true },
  { x: 0.58, y: 0.52, s: 14, v: 0.015, beamed: false },
  { x: 0.82, y: 0.67, s: 19, v: 0.021, beamed: true },
  { x: 0.28, y: 0.72, s: 15, v: 0.018, beamed: false },
  { x: 0.5, y: 0.88, s: 18, v: 0.02, beamed: false },
  { x: 0.05, y: 0.92, s: 13, v: 0.013, beamed: true },
];

function drawMusicNote(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, beamed: boolean) {
  const head = (hx: number, hy: number) => {
    ctx.beginPath();
    ctx.ellipse(hx, hy, s * 0.46, s * 0.33, -0.35, 0, Math.PI * 2);
    ctx.fill();
  };
  const stemW = s * 0.15;
  const stemH = s * 1.9;
  const stemX = x + s * 0.32;
  head(x, y);
  ctx.fillRect(stemX, y - stemH, stemW, stemH);
  if (beamed) {
    const dx = s * 1.7;
    const dy = s * 0.28;
    head(x + dx, y - dy);
    ctx.fillRect(stemX + dx, y - dy - stemH, stemW, stemH);
    ctx.beginPath();
    ctx.moveTo(stemX, y - stemH);
    ctx.lineTo(stemX + dx + stemW, y - dy - stemH);
    ctx.lineTo(stemX + dx + stemW, y - dy - stemH + s * 0.42);
    ctx.lineTo(stemX, y - stemH + s * 0.42);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(stemX + stemW, y - stemH);
    ctx.quadraticCurveTo(stemX + s * 0.7, y - stemH + s * 0.55, stemX + s * 0.95, y - stemH + s * 1.15);
    ctx.quadraticCurveTo(stemX + s * 0.55, y - stemH + s * 0.8, stemX + stemW, y - stemH + s * 0.7);
    ctx.closePath();
    ctx.fill();
  }
}

function drawBackground(ctx: CanvasRenderingContext2D, W: number, H: number, wallSec: number) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#1a2a8c");
  g.addColorStop(0.6, "#121b5c");
  g.addColorStop(1, "#0b1236");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgba(255, 255, 255, 0.09)";
  const span = H + 80;
  for (const n of BG_NOTES) {
    // Trôi lên rất chậm, ra khỏi mép trên thì vào lại từ dưới
    const y = (((n.y * span - wallSec * n.v * span) % span) + span) % span;
    drawMusicNote(ctx, n.x * W, y, n.s, n.beamed);
  }
}

export interface SceneInput {
  ctx: CanvasRenderingContext2D;
  W: number;
  H: number;
  sprites: Sprites;
  /** Thời điểm bài (giây); âm là đang đếm ngược. `null` là khung tĩnh trước và sau lượt chơi. */
  now: number | null;
  wallSec: number;
  notes: readonly GameArrow[];
  scorer: LiveScorer | null;
  effects: Effects;
  easySec: number;
  durationSec: number;
}

export function drawScene({ ctx, W, H, sprites, now, wallSec, notes, scorer, effects, easySec, durationSec }: SceneInput) {
  const { dpr, arrowSize, receptorR } = sprites;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawBackground(ctx, W, H, wallSec);

  const laneW = W / LANES;
  const receptorY = H - receptorR - 16;
  const travel = receptorY + arrowSize;
  const t = now ?? -99;

  for (let lane = 0; lane < LANES; lane++) {
    const x = (lane + 0.5) * laneW;
    const since = t - effects.lanePressed[lane];
    const lit = since >= 0 && since < 0.12;
    if (lit) {
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = LANE_STYLES[lane].fill;
      ctx.fillRect(lane * laneW, 0, laneW, H);
      ctx.globalAlpha = 1;
    }
    blit(ctx, lit ? sprites.receptorsLit[lane] : sprites.receptors[lane], dpr, x, receptorY, lit ? 1.08 : 1);
    const hitAge = t - effects.laneHit[lane];
    if (hitAge >= 0 && hitAge < 0.28) {
      const p = hitAge / 0.28;
      ctx.globalAlpha = 1 - p;
      ctx.strokeStyle = LANE_STYLES[lane].light;
      ctx.lineWidth = 5 * (1 - p) + 1;
      ctx.beginPath();
      ctx.arc(x, receptorY, receptorR * (1 + p * 0.75), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  if (now === null || !scorer) return;

  // Mũi tên đang rơi. Mảng sắp theo thời gian và mọi mũi tên có thời gian rơi dưới 2 giây nên dừng được ở mũi tên quá xa.
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    const dt = n.t - now;
    if (dt > 2) break;
    if (dt > n.approachSec || dt < -GOOD_SEC - MISS_FADE_SEC || scorer.hit[i]) continue;
    const y = receptorY - (dt / n.approachSec) * travel;
    const x = (n.lane + 0.5) * laneW;
    if (scorer.judged[i]) {
      ctx.globalAlpha = 0.55;
      blit(ctx, sprites.missed[n.lane], dpr, x, y);
      ctx.globalAlpha = 1;
    } else {
      blit(ctx, sprites.arrows[n.lane], dpr, x, y);
    }
  }

  const s = scorer.state;
  // Bảng điểm giữa trên
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(8, 12, 44, 0.62)";
  ctx.beginPath();
  ctx.roundRect(W / 2 - 74, 14, 148, 50, 12);
  ctx.fill();
  ctx.fillStyle = "rgba(233, 236, 255, 0.72)";
  ctx.font = `700 11px ${FONT}`;
  ctx.fillText("ĐIỂM", W / 2, 30);
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 22px ${FONT}`;
  ctx.fillText(s.score.toLocaleString("vi-VN"), W / 2, 55);

  if (s.combo >= 2) {
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 40px ${FONT}`;
    ctx.fillText(`${s.combo}`, W / 2, H * 0.36);
    ctx.font = `700 12px ${FONT}`;
    ctx.fillStyle = "rgba(233, 236, 255, 0.8)";
    ctx.fillText("COMBO", W / 2, H * 0.36 + 20);
  }
  if (effects.judgement) {
    const age = now - effects.judgement.at;
    if (age >= 0 && age < 0.5) {
      ctx.globalAlpha = 1 - age / 0.5;
      ctx.fillStyle = JUDGE_COLOR[effects.judgement.kind];
      ctx.font = `800 30px ${FONT}`;
      ctx.fillText(JUDGE_LABEL[effects.judgement.kind], W / 2, H * 0.47 - age * 30);
      ctx.globalAlpha = 1;
    }
  }
  if (now >= easySec && now < easySec + 1.6) {
    ctx.globalAlpha = Math.min(1, (easySec + 1.6 - now) / 0.5);
    ctx.fillStyle = "#ffd166";
    ctx.font = `800 26px ${FONT}`;
    ctx.fillText("Tăng tốc!", W / 2, H * 0.22);
    ctx.globalAlpha = 1;
  }
  if (now < 0) {
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 64px ${FONT}`;
    ctx.fillText(`${Math.ceil(-now)}`, W / 2, H * 0.34);
    ctx.font = `600 15px ${FONT}`;
    ctx.fillStyle = "rgba(233, 236, 255, 0.85)";
    ctx.fillText("Sẵn sàng...", W / 2, H * 0.34 + 30);
  }
  const progress = Math.max(0, Math.min(1, now / durationSec));
  ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
  ctx.fillRect(0, 0, W, 4);
  ctx.fillStyle = "#17e0bc";
  ctx.fillRect(0, 0, W * progress, 4);
}
