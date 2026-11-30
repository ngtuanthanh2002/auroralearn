"use client";

import { FileSpreadsheet, Loader2 } from "lucide-react";
import { useState } from "react";
import { downloadFile } from "@/lib/api/client";
import { playersXlsxPath } from "@/lib/api/game";
import { errorMessage, toast } from "@/lib/state/toastStore";

/**
 * Chỉ admin: tải file Excel mọi người chơi (hạng, biệt danh, EMAIL, điểm, độ lệch, giờ chơi...) để liên hệ trao thưởng.
 * Bảng xếp hạng công khai chỉ có top 20 và không có email, nên file này là nơi duy nhất có đủ danh sách.
 */
export function ExportPlayers({ players }: { players: number }) {
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    try {
      const d = new Date();
      const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
      await downloadFile(playersXlsxPath, `aurora-mini-game-nguoi-choi-${stamp}.xlsx`);
      toast.success("Đã tải danh sách người chơi");
    } catch (e) {
      toast.error(errorMessage(e, "Không tải được danh sách người chơi"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card p-5 text-sm" aria-labelledby="export-players-title">
      <h2 id="export-players-title" className="font-display mb-1 text-base text-ink">
        Quản trị: danh sách người chơi
      </h2>
      <p className="mb-3 text-ink-muted">
        File Excel gồm {players.toLocaleString("vi-VN")} người đã có điểm và cả người bỏ dở: hạng, biệt danh, email, điểm, độ lệch, giờ chơi.
      </p>
      <button type="button" onClick={run} disabled={busy} className="btn-pill btn-navy">
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <FileSpreadsheet className="size-4" aria-hidden />}
        Xuất Excel
      </button>
    </section>
  );
}
