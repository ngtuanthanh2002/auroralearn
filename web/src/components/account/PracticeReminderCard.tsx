"use client";

import { BellRing } from "lucide-react";
import { useEffect, useState } from "react";
import { getBillingMe, setPracticeReminders } from "@/lib/api/billing";
import { errorMessage, toast } from "@/lib/state/toastStore";

/**
 * Bật / tắt email nhắc luyện tập (quyền lợi Premium, khách 2026-11-19). Thư nhắc có liên kết về trang này để tắt.
 * Người không có Premium vẫn thấy công tắc (lưu sẵn lựa chọn), kèm ghi chú chỉ gửi khi có Premium.
 */
export function PracticeReminderCard() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [premium, setPremium] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    getBillingMe()
      .then((me) => {
        if (!alive || typeof me.practiceReminders !== "boolean") return;
        setEnabled(me.practiceReminders);
        setPremium(me.entitlement.tier === "premium" && me.entitlement.source === "subscription");
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  if (enabled === null) return null;

  const toggle = async () => {
    setBusy(true);
    try {
      const res = await setPracticeReminders(!enabled);
      setEnabled(res.practiceReminders);
      toast.success(res.practiceReminders ? "Đã bật email nhắc luyện tập." : "Đã tắt email nhắc luyện tập.");
    } catch (e) {
      toast.error(`Không lưu được: ${errorMessage(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card flex flex-wrap items-center justify-between gap-4 p-5" data-testid="practice-reminders">
      <div className="max-w-xl">
        <h2 className="font-display text-lg text-ink">
          <BellRing className="mr-2 inline-block size-4 align-[-0.15em] text-brand" aria-hidden />
          Email nhắc luyện tập
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          Khi bạn bỏ tập vài ngày, Aurora gửi một thư nhắc ngắn.{" "}
          {premium ? "Gói Premium của bạn đang có quyền lợi này." : "Thư nhắc chỉ gửi khi tài khoản có gói Premium."}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        aria-label="Email nhắc luyện tập"
        onClick={() => void toggle()}
        disabled={busy}
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition disabled:opacity-60 ${enabled ? "bg-brand" : "bg-line"}`}
      >
        <span className={`inline-block size-5 rounded-full bg-white shadow transition ${enabled ? "translate-x-6" : "translate-x-1"}`} />
      </button>
    </section>
  );
}
