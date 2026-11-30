"use client";

import { Trophy } from "lucide-react";
import type { LeaderboardData } from "@/lib/api/game";

/**
 * Bảng xếp hạng: top 20, hiện BIỆT DANH (không email). Bằng điểm thì độ lệch trung bình nhỏ hơn xếp trên, nên cột độ lệch
 * phải hiện để người chơi hiểu vì sao cùng điểm mà khác hạng.
 * Khách (2026-11-07): có trao thưởng cho người đứng đầu nhưng KHÔNG ghi giải thưởng lên bảng.
 */
export function Leaderboard({ data }: { data: LeaderboardData }) {
  return (
    <section className="card p-5" aria-labelledby="leaderboard-title">
      <h2 id="leaderboard-title" className="font-display mb-3 flex items-center gap-2 text-lg">
        <Trophy className="size-5 text-brand" aria-hidden />
        Bảng xếp hạng
      </h2>
      {data.rows.length === 0 && <p className="text-sm text-ink-muted">Chưa có ai ghi điểm. Bạn chơi trước đi.</p>}
      {data.rows.length > 0 && (
        <ol className="divide-y divide-line text-sm">
          {data.rows.map((r) => (
            <li key={r.userId} className="flex items-center gap-3 py-2">
              <span className={`w-7 shrink-0 text-right font-display text-base ${r.rank <= 3 ? "text-brand" : "text-ink-muted"}`}>{r.rank}</span>
              <span className="min-w-0 flex-1 truncate font-semibold text-ink">{r.nickname}</span>
              <span className="shrink-0 text-xs text-ink-muted" title="Độ lệch trung bình so với nhịp">{r.meanErrorMs === null ? "-" : `lệch ${r.meanErrorMs.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ms`}</span>
              <span className="shrink-0 text-xs text-ink-muted">{Math.round(r.accuracy * 100)}%</span>
              <span className="w-16 shrink-0 text-right font-display text-base text-ink">{r.score.toLocaleString("vi-VN")}</span>
            </li>
          ))}
        </ol>
      )}
      {data.rows.length > 0 && <p className="mt-3 text-xs leading-relaxed text-ink-muted">Bằng điểm: ai có độ lệch trung bình nhỏ hơn (bấm sát nhịp hơn) xếp trên; vẫn bằng thì ai hoàn thành trước xếp trên.</p>}
      {data.me && (
        <p className="mt-3 border-t border-line pt-3 text-sm text-ink">
          Bạn đang xếp hạng <strong>{data.me.rank}</strong> trên {data.players} người chơi với {data.me.score.toLocaleString("vi-VN")} điểm.
        </p>
      )}
    </section>
  );
}
