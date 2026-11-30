"use client";

import { useState } from "react";
import { updateStoredUser } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/client";
import { setNickname } from "@/lib/api/game";
import { toast } from "@/lib/state/toastStore";

/**
 * Đặt biệt danh hiện trên bảng xếp hạng. Bảng không hiện email (khách 2026-11-07), nên phải có biệt danh mới ghi điểm.
 * Quy tắc trùng với máy chủ (NicknameIn): 2 đến 20 ký tự, chữ, số, khoảng trắng và _ . -
 */
export function NicknameForm({ current, onSaved }: { current?: string | null; onSaved?: (nickname: string) => void }) {
  const [value, setValue] = useState(current ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const user = await setNickname(value);
      updateStoredUser(user);
      toast.success(`Biệt danh của bạn: ${user.nickname}`);
      onSaved?.(user.nickname ?? value);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không lưu được biệt danh");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <label htmlFor="nickname" className="text-sm font-semibold text-ink">
        Biệt danh trên bảng xếp hạng
      </label>
      <div className="flex gap-2">
        <input
          id="nickname"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          minLength={2}
          maxLength={20}
          required
          placeholder="Ví dụ: Tiên Phan"
          className="min-w-0 flex-1 rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink"
        />
        <button type="submit" disabled={busy} className="btn-pill btn-navy">
          {busy ? "Đang lưu..." : current ? "Đổi" : "Lưu"}
        </button>
      </div>
      <p className="text-xs text-ink-muted">2 đến 20 ký tự: chữ, số, khoảng trắng, dấu gạch. Mọi người thấy tên này, không thấy email.</p>
      {error && (
        <p className="text-sm text-wrong" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
