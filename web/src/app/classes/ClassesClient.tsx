"use client";

import { CircleCheck, Clock, GraduationCap, Play, Users } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/api/auth";
import { getBillingMe, type BillingMe } from "@/lib/api/billing";
import { ApiError } from "@/lib/api/client";
import { errorMessage, toast } from "@/lib/state/toastStore";
import {
  DIFFICULTY_LABEL,
  HAND_LABEL,
  joinClass,
  listClasses,
  myAssignments,
  practiceHref,
  type Assignment,
  type ClassRoom,
} from "@/lib/api/classes";
import { PageHero } from "@/components/layout/PageHero";
import { PAGE_HERO } from "@/lib/pageHeroes";
import { SignInRequired } from "@/components/layout/SignInRequired";

function dueLabel(iso: string | null): { text: string; late: boolean } {
  if (!iso) return { text: "Không đặt hạn", late: false };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { text: "Không đặt hạn", late: false };
  const late = d.getTime() < Date.now();
  return {
    text: `${late ? "Quá hạn" : "Hạn"} ${d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" })}`,
    late,
  };
}

export default function ClassesClient() {
  const { user } = useAuth();
  const [rooms, setRooms] = useState<ClassRoom[] | null>(null);
  const [assignments, setAssignments] = useState<Assignment[] | null>(null);
  const [me, setMe] = useState<BillingMe | null>(null);
  const [code, setCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinOk, setJoinOk] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const reload = useCallback(() => {
    // Tách từng request: một cái lỗi không làm trắng cả trang.
    listClasses()
      .then((r) => setRooms(r.studying))
      .catch((e: unknown) => {
        setRooms([]);
        setLoadError(e instanceof ApiError ? e.message : String(e));
      });
    myAssignments()
      .then(setAssignments)
      .catch(() => setAssignments([]));
  }, []);

  useEffect(() => {
    if (!user) return;
    reload();
    getBillingMe()
      .then(setMe)
      .catch(() => setMe(null));
  }, [user, reload]);

  async function join(e: React.FormEvent) {
    e.preventDefault();
    setJoinError(null);
    setJoinOk(null);
    setJoining(true);
    try {
      const room = await joinClass(code.trim().toUpperCase());
      setJoinOk(`Đã vào lớp ${room.name}.`);
      toast.success(`Đã vào lớp ${room.name}.`);
      setCode("");
      reload();
    } catch (err: unknown) {
      const msg = errorMessage(err);
      setJoinError(msg);
      toast.error(`Không vào được lớp: ${msg}`);
    } finally {
      setJoining(false);
    }
  }

  if (!user) {
    return <SignInRequired title="Lớp học của tôi" subtitle="Bài giáo viên giao và kết quả hệ thống ghi nhận cho bạn." reason="Đăng nhập để vào lớp bằng mã giáo viên đưa và xem bài được giao." next="/classes" />;
  }

  const canTeach = me?.entitlement.canTeach === true;

  return (
    <>
    <PageHero
      {...PAGE_HERO.classes}
      actions={
        canTeach ? (
          <Link href="/teach" className="btn-pill btn-outline-light">
            <GraduationCap className="size-4" aria-hidden />
            Lớp tôi dạy
          </Link>
        ) : undefined
      }
    />
    <div className="mx-auto w-full max-w-7xl px-5 py-8">

      {loadError && (
        <p className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-700">{loadError}</p>
      )}

      <section className="mt-6 card p-5">
        <h2 className="font-display text-lg text-ink">Vào lớp bằng mã</h2>
        <p className="mt-1 text-sm text-ink-muted">Giáo viên đọc cho bạn mã gồm 6 ký tự.</p>
        <form onSubmit={join} className="mt-4 flex flex-wrap gap-3">
          <label className="sr-only" htmlFor="join-code">
            Mã lớp
          </label>
          <input
            id="join-code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="VD: K7M2QP"
            maxLength={12}
            className="w-44 rounded-xl border border-line bg-surface px-4 py-2.5 font-mono text-lg tracking-[0.2em] text-ink uppercase"
          />
          <button
            type="submit"
            disabled={joining || code.trim().length === 0}
            className="rounded-full bg-mint px-4 py-2.5 text-sm font-bold text-brand hover:bg-mint-hover disabled:opacity-60"
          >
            {joining ? "Đang vào..." : "Vào lớp"}
          </button>
        </form>
        {joinError && <p className="mt-3 text-sm text-rose-700">{joinError}</p>}
        {joinOk && <p className="mt-3 text-sm text-mint-ink">{joinOk}</p>}
      </section>

      <section className="mt-8">
        <h2 className="font-display text-xl text-ink">Bài được giao</h2>
        {assignments === null ? (
          <div className="mt-4 space-y-3">
            {[0, 1].map((i) => (
              <div key={i} className="card h-24 animate-pulse" />
            ))}
          </div>
        ) : assignments.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-line px-5 py-8 text-center text-sm text-ink-muted">
            Chưa có bài nào được giao. Khi giáo viên giao bài, bài sẽ hiện ở đây.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {assignments.map((a) => {
              const due = dueLabel(a.dueAt);
              const r = a.myResult;
              return (
                <li key={a.id} className="card p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-lg text-ink">{a.title}</h3>
                        {r?.passed ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-mint-soft px-2.5 py-0.5 text-[11px] font-semibold text-mint-ink">
                            <CircleCheck className="size-3.5" aria-hidden />
                            Đã đạt
                          </span>
                        ) : (
                          <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-semibold text-ink-muted">
                            Chưa đạt
                          </span>
                        )}
                        <span className={`inline-flex items-center gap-1 text-[11px] ${due.late ? "text-rose-700" : "text-ink-muted"}`}>
                          <Clock className="size-3.5" aria-hidden />
                          {due.text}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-ink-muted">
                        {a.className ? `${a.className} · ` : ""}
                        {a.songTitle ?? a.songId}
                      </p>
                      {a.instructions && <p className="mt-2 text-sm leading-relaxed text-ink">{a.instructions}</p>}
                      <p className="mt-2 text-xs text-ink-muted">
                        Yêu cầu: {DIFFICULTY_LABEL[a.difficulty]} · {HAND_LABEL[a.hand]} · từ{" "}
                        {Math.round(a.minTempo * 100)}% tốc độ · đạt {Math.round(a.targetScore)} điểm trở lên · chế độ
                        chấm điểm (không phải chế độ chờ nốt)
                      </p>
                      {r && r.attempts > 0 && (
                        <p className="mt-1 text-xs text-ink-muted">
                          Đã luyện {r.attempts} lần, điểm cao nhất {Math.round(r.bestOverall)}.
                        </p>
                      )}
                      {r?.teacherComment && (
                        <p className="mt-3 rounded-xl border border-brand/30 bg-brand-soft px-4 py-2.5 text-sm text-ink">
                          Nhận xét của giáo viên: {r.teacherComment}
                        </p>
                      )}
                    </div>
                    <Link
                      href={practiceHref(a)}
                      className="inline-flex shrink-0 items-center gap-2 rounded-full bg-mint px-4 py-2.5 text-sm font-bold text-brand hover:bg-mint-hover"
                    >
                      <Play className="size-4" aria-hidden />
                      Luyện bài
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="mt-8">
        <h2 className="font-display text-xl text-ink">Lớp đang tham gia</h2>
        {rooms === null ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1].map((i) => (
              <div key={i} className="card h-28 animate-pulse" />
            ))}
          </div>
        ) : rooms.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-line px-5 py-8 text-center text-sm text-ink-muted">
            Bạn chưa ở lớp nào.
          </p>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {rooms.map((r) => (
              <article key={r.id} className="card p-5">
                <h3 className="font-display text-lg text-ink">{r.name}</h3>
                <p className="mt-1 text-sm text-ink-muted">{r.orgName ?? ""}</p>
                <p className="mt-3 flex items-center gap-2 text-xs text-ink-muted">
                  <Users className="size-3.5" aria-hidden />
                  {r.studentCount ?? 0} học sinh
                  {r.teacherEmail ? ` · Giáo viên: ${r.teacherEmail}` : ""}
                </p>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
    </>
  );
}
