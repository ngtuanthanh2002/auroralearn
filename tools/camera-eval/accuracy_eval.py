"""Đo độ chính xác camera PianoAI trên PianoVAM - bản 2 (căn thời gian theo video, baseline công bằng, thử biến thể z).

Vào: một hoặc nhiều cặp <rec.json> <nhãn.tsv>. Mỗi khung trong rec có vt = video.currentTime lúc chụp (giây, tính từ lúc
mở luồng camera giả; Chrome phát file y4m 45 s và lặp lại) → thời điểm trong clip = vt mod CLIP.

[1] Định vị phím (dùng cho chế độ đàn thật: MIDI báo nốt, camera gán ngón): tại mỗi onset nhãn, khung gần nhất (≤ 70 ms)
    có đầu ngón nào nằm đúng phím / lệch ≤ 1 nửa cung. Baseline: xáo trộn cao độ nốt nhãn (giữ thời điểm) 200 lần.
    Kiểm tra căn thời gian: độ chính xác theo offset trong [-1.0, 1.0] s phải đạt đỉnh gần 0.
[2] Phát hiện nhấn (chế độ bàn phím giấy / trên không): mô phỏng ĐÚNG logic web (y đầu ngón so với MCP, PRESS_ONE_EURO,
    DEFAULT_PRESS_PARAMS). Precision/recall ±150 ms theo thời điểm, đúng cao độ trong các cặp khớp.
[3] Biến thể thử nghiệm cho camera nhìn từ trên: dùng z (độ sâu tương đối MediaPipe) thay y. Ngưỡng chọn trên file ĐẦU TIÊN,
    báo kết quả trên các file còn lại (không tự khớp dữ liệu kiểm tra).
"""
import json
import math
import sys

import numpy as np

CLIP, TOL = 45.0, 0.15
FINGERS = {1: (2, 4), 2: (5, 8), 3: (9, 12), 4: (13, 16), 5: (17, 20)}
WEB_P = dict(down=0.25, stop=0.08, release=0.025, travel=0.008, refr=0.08, maxdur=0.35)
pairs_args = sys.argv[1:]
datasets = [(pairs_args[i], pairs_args[i + 1]) for i in range(0, len(pairs_args), 2)]


class OneEuro:
    def __init__(self, mc=3.0, beta=10.0, dc=1.0):
        self.mc, self.beta, self.dc, self.x, self.dx, self.t = mc, beta, dc, None, 0.0, 0.0

    @staticmethod
    def a(c, dt):
        return 1 / (1 + (1 / (2 * math.pi * c)) / dt)

    def __call__(self, x, t):
        if self.x is None:
            self.x, self.t = x, t
            return x
        dt = t - self.t
        if dt <= 0:
            return self.x
        dxh = self.a(self.dc, dt) * ((x - self.x) / dt) + (1 - self.a(self.dc, dt)) * self.dx
        al = self.a(self.mc + self.beta * abs(dxh), dt)
        self.x, self.dx, self.t = al * x + (1 - al) * self.x, dxh, t
        return self.x


def load(rec_path, tsv_path):
    rec = json.load(open(rec_path, encoding="utf-8"))
    frames = [f for f in rec["frames"] if "vt" in f]
    gt = []
    for line in open(tsv_path, encoding="utf-8"):
        if line.startswith("#") or not line.strip():
            continue
        c = line.split("\t")
        if float(c[0]) < CLIP:
            gt.append((float(c[0]), int(c[3])))
    return frames, gt


def detect(frames, axis, p):
    """axis 1 = y (logic web), 2 = z (thử nghiệm). Trả về [(vt_mod, midi)]."""
    state, filt, presses, present = {}, {}, [], set()
    for fr in frames:
        t = fr["t"]
        seen = set()
        for h in fr["raw"]:
            hand = h["label"]
            if hand in seen:
                continue
            seen.add(hand)
            lm = h["lm"]
            for f, (mcp, tip) in FINGERS.items():
                k = (hand, f)
                rel = filt.setdefault(k + ("t",), OneEuro())(lm[tip][axis], t) - filt.setdefault(k + ("b",), OneEuro())(lm[mcp][axis], t)
                s = state.setdefault(k, dict(phase="idle", prev=None, pt=0.0, sr=0.0, st=0.0, pr=0.0, last=-1e9))
                if s["prev"] is None or t <= s["pt"]:
                    s["prev"], s["pt"] = rel, t
                    continue
                v = (rel - s["prev"]) / (t - s["pt"])
                if s["phase"] == "idle":
                    if v > p["down"] and t - s["last"] > p["refr"]:
                        s.update(phase="descending", sr=s["prev"], st=s["pt"])
                elif s["phase"] == "descending":
                    if t - s["st"] > p["maxdur"] or v < -p["stop"]:
                        s["phase"] = "idle"
                    elif abs(v) < p["stop"]:
                        if rel - s["sr"] >= p["travel"]:
                            s.update(phase="pressed", pr=rel, last=t)
                            midi = next((tp["midi"] for tp in fr["tips"] if tp["hand"] == hand and tp["finger"] == f), None)
                            if midi is not None:
                                presses.append((fr["vt"] % CLIP, midi))
                        else:
                            s["phase"] = "idle"
                elif s["phase"] == "pressed":
                    if s["pr"] - rel > p["release"]:
                        s["phase"] = "idle"
                    elif rel > s["pr"]:
                        s["pr"] = rel
                s["prev"], s["pt"] = rel, t
        for hand in present - seen:
            for f in FINGERS:
                state.pop((hand, f), None)
                filt.pop((hand, f, "t"), None)
                filt.pop((hand, f, "b"), None)
        present = seen
    return presses


def press_metrics(presses, gt):
    gt_t = np.array([g[0] for g in gt])
    used, pairs = set(), []
    for i in np.argsort([p[0] for p in presses]):
        d = np.abs(gt_t - presses[i][0])
        for j in np.argsort(d):
            if d[j] > TOL:
                break
            if j not in used:
                used.add(j)
                pairs.append((i, j))
                break
    n = len(pairs)
    exact = sum(1 for i, j in pairs if presses[i][1] == gt[j][1])
    return n, (n / len(presses) if presses else 0.0), n / len(gt), exact


def localization(frames, gt, offset=0.0, notes=None):
    vt = np.array([f["vt"] % CLIP for f in frames]) + offset
    notes = notes if notes is not None else [g[1] for g in gt]
    vis = ex = near = 0
    for (t0, _), note in zip(gt, notes):
        d = np.abs(vt - t0)
        i = int(np.argmin(d))
        if d[i] > 0.07:
            continue
        vis += 1
        mids = [tp["midi"] for tp in frames[i]["tips"] if tp["midi"] is not None]
        ex += note in mids
        near += any(abs(m - note) <= 1 for m in mids)
    return vis, ex, near


rng = np.random.default_rng(0)
all_rows = []
for rec_path, tsv_path in datasets:
    frames, gt = load(rec_path, tsv_path)
    dur = frames[-1]["t"] - frames[0]["t"]
    print(f"\n=== {rec_path}: frames={len(frames)} ({len(frames)/dur:.1f} nhận diện/s), hands/frame={np.mean([len(f['raw']) for f in frames]):.2f}, onset nhãn={len(gt)}")
    vis, ex, near = localization(frames, gt)
    base = [localization(frames, gt, notes=list(rng.permutation([g[1] for g in gt])))[1] for _ in range(200)]
    print(f"[1] định vị phím: có khung={vis}/{len(gt)}; đúng phím={ex} ({ex/max(1,vis):.0%}); lệch ≤1 nửa cung={near} ({near/max(1,vis):.0%}); baseline xáo cao độ: đúng phím {np.mean(base)/max(1,vis):.0%}")
    sweep = [(off, localization(frames, gt, offset=off)[1]) for off in np.arange(-1.0, 1.01, 0.1)]
    best_off = max(sweep, key=lambda x: x[1])
    print(f"    kiểm tra căn thời gian: đỉnh đúng phím tại offset {best_off[0]:+.1f}s ({best_off[1]} nốt) so với offset 0 ({ex} nốt)")
    pr = detect(frames, 1, WEB_P)
    n, prec, rec, exact = press_metrics(pr, gt)
    print(f"[2] phát hiện nhấn (logic web, trục y): presses={len(pr)} precision={prec:.2f} recall={rec:.2f} đúng cao độ trong cặp khớp={exact}/{n}")
    all_rows.append((rec_path, frames, gt))

print("\n[3] biến thể trục z (chọn ngưỡng trên file đầu, kiểm tra trên file còn lại)")
if all_rows:
    tune_frames, tune_gt = all_rows[0][1], all_rows[0][2]
    grid = []
    for down in (0.05, 0.1, 0.2, 0.4):
        for travel in (0.002, 0.005, 0.01):
            for stop in (0.03, 0.08):
                p = dict(WEB_P, down=down, travel=travel, stop=stop, release=travel * 2)
                n, prec, rec, exact = press_metrics(detect(tune_frames, 2, p), tune_gt)
                f1 = 2 * prec * rec / (prec + rec) if prec + rec else 0.0
                grid.append((f1, p, prec, rec))
    f1, best, prec, rec = max(grid, key=lambda g: g[0])
    print(f"    chọn trên {all_rows[0][0]}: down={best['down']} travel={best['travel']} stop={best['stop']} → F1={f1:.2f} (P={prec:.2f} R={rec:.2f})")
    for rec_path, frames, gt in all_rows[1:]:
        pr = detect(frames, 2, best)
        n, prec, rec, exact = press_metrics(pr, gt)
        f1 = 2 * prec * rec / (prec + rec) if prec + rec else 0.0
        print(f"    kiểm tra {rec_path}: presses={len(pr)} P={prec:.2f} R={rec:.2f} F1={f1:.2f} đúng cao độ trong cặp khớp={exact}/{n}")
