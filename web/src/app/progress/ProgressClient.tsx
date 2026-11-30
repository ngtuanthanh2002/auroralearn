"use client";

import { ArrowRight, Timer } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { MasteryBarChart, type MasteryRow } from "@/components/charts/MasteryBarChart";
import { ScoreLineChart } from "@/components/charts/ScoreLineChart";
import { ChangePasswordCard } from "@/components/account/ChangePasswordCard";
import { PracticeReminderCard } from "@/components/account/PracticeReminderCard";
import { EmailVerifyCard } from "@/components/account/EmailVerifyCard";
import { useAuth } from "@/lib/api/auth";
import { ApiError, apiFetch } from "@/lib/api/client";
import { DEMO_SONGS } from "@/lib/song/demoSongs";
import { PageHero } from "@/components/layout/PageHero";
import { PAGE_HERO } from "@/lib/pageHeroes";
import { PageLoading } from "@/components/layout/PageLoading";
import { SignInRequired } from "@/components/layout/SignInRequired";

/** Theo server/app/services/personalization.py (build_profile / build_recommendations). */
interface SkillItem {
  skill: string;
  label: string;
  attempts: number;
  correct: number;
  accuracy: number | null;
  weightedAccuracy: number | null;
  mastery: number;
  category?: string;
}

interface Profile {
  userId: string;
  sessionCount: number;
  totalPracticeSec: number;
  lastPracticedAt: string | null;
  weightedOverall: number | null;
  extraNotes: number;
  skills: Partial<Record<"hand" | "pitchClass" | "octave" | "interval" | "rhythm", SkillItem[]>>;
  weakestSkills: SkillItem[];
  timing: { sessions: number; meanOffset?: number | null; steadiness?: number | null; onTimeRatio?: number | null; driftSlope?: number | null; tendency?: string | null };
  tempo: { successThreshold: number; maxTempoFactor: number | null };
  fingering: { attempts: number; correct: number; accuracy: number | null } | null;
}

interface Recommendation {
  kind: string;
  songId: string;
  title: string;
  rangeStart: number;
  rangeEnd: number;
  difficulty: "easy" | "normal" | "hard";
  tempoFactor: number;
  mode: "wait" | "play";
  reason: string;
}

interface SessionRow {
  id: string;
  songId: string;
  difficulty: string;
  mode: string;
  tempoFactor: number;
  startedAt: string | null;
  result: { overall: number; noteAccuracy: number };
  /** Tên bài (server chỉ trả khi người dùng còn đọc được bài). */
  songTitle?: string | null;
}

const KIND_LABEL: Record<string, string> = {
  weak_segment: "Đoạn khó",
  tempo_up: "Tăng tốc độ",
  difficulty_up: "Lên độ khó",
  tempo_down: "Giảm tốc độ",
  difficulty_down: "Hạ độ khó",
  wait_mode: "Chế độ chờ",
  review: "Ôn tập",
};

const DIFF_VI: Record<string, string> = { easy: "Dễ", normal: "Vừa", hard: "Khó" };

function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h > 0 ? `${h} giờ ${m} phút` : `${m} phút`;
}

function toRows(items: SkillItem[] | undefined): MasteryRow[] {
  return (items ?? []).map((s) => ({ key: s.skill, label: s.label, value: s.mastery, attempts: s.attempts, correct: s.correct }));
}

export default function ProgressClient() {
  const { user } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [recs, setRecs] = useState<Recommendation[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [tableView, setTableView] = useState(false);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    // Hồ sơ + gợi ý trong một request (server chỉ đọc lịch sử tập một lần). Máy chủ cũ chưa có /me/summary thì gọi
    // hai endpoint riêng như trước.
    apiFetch<{ profile: Profile; recommendations: Recommendation[] }>("/me/summary")
      .then((r) => {
        if (!alive) return;
        setProfile(r.profile);
        setRecs(r.recommendations);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        if (!(e instanceof ApiError && e.status === 404)) {
          setError(e instanceof Error ? e.message : String(e));
          return;
        }
        // Hồ sơ là bắt buộc; gợi ý hỏng thì vẫn hiện phần còn lại.
        apiFetch<Profile>("/me/profile")
          .then((p) => alive && setProfile(p))
          .catch((err: unknown) => alive && setError(err instanceof Error ? err.message : String(err)));
        apiFetch<Recommendation[]>("/me/recommendations")
          .then((rec) => alive && setRecs(rec))
          .catch(() => alive && setRecs([]));
      });
    // Tên bài đi kèm từng buổi tập (`songTitle`): không còn phải tải cả thư viện 500 bài chỉ để lấy tên.
    apiFetch<SessionRow[]>("/sessions?limit=30")
      .then((s) => alive && setSessions(s))
      .catch(() => alive && setSessions([]));
    return () => {
      alive = false;
    };
  }, [user]);

  const songTitles = useMemo(() => {
    const m = new Map(DEMO_SONGS.map((d) => [d.id, d.build().meta.title] as const));
    for (const s of sessions) if (s.songTitle) m.set(s.songId, s.songTitle);
    return m;
  }, [sessions]);

  const points = useMemo(
    () =>
      [...sessions]
        .reverse()
        .map((s) => ({
          label: s.startedAt ? new Date(s.startedAt).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" }) : "-",
          detail: `${songTitles.get(s.songId) ?? recs.find((r) => r.songId === s.songId)?.title ?? s.songId} · ${DIFF_VI[s.difficulty] ?? s.difficulty} · ${Math.round(s.tempoFactor * 100)}%`,
          value: s.result.overall,
        })),
    [sessions, songTitles, recs],
  );

  if (!user) {
    return <SignInRequired title="Tiến độ của bạn" subtitle="Điểm mạnh, điểm yếu và gợi ý bài tập tính từ các buổi tập đã lưu." reason="Đăng nhập để hệ thống lưu buổi tập, ghi nhớ điểm mạnh điểm yếu và gợi ý bài mỗi ngày." next="/progress" />;
  }
  if (error) return <p className="mx-auto max-w-xl px-5 py-20 text-center text-rose-700">Không tải được tiến độ: {error}</p>;
  if (!profile) return <PageLoading {...PAGE_HERO.progress} />;

  const hands = profile.skills.hand ?? [];
  const right = hands.find((h) => h.skill.endsWith("right"));
  const left = hands.find((h) => h.skill.endsWith("left"));
  const tendencyText =
    profile.timing.tendency === "late" ? "Hay chơi chậm hơn nhịp" : profile.timing.tendency === "early" ? "Hay chơi vội hơn nhịp" : profile.timing.sessions > 0 ? "Nhịp khá đều" : "Chưa đủ dữ liệu";

  return (
    <>
    <PageHero
      {...PAGE_HERO.progress}
    />
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-5 py-8">

      {profile.sessionCount === 0 ? (
        <div className="card p-8 text-center">
          <p className="text-lg font-semibold">Chưa có buổi tập nào được lưu</p>
          <p className="mt-1 text-sm text-ink-muted">Chơi một bài ở chế độ “Chấm điểm” - kết quả sẽ tự lưu và hồ sơ năng lực sẽ xuất hiện ở đây.</p>
          <Link href="/library" className="mt-5 inline-block rounded-full bg-mint px-5 py-2.5 text-sm font-bold text-brand hover:bg-mint-hover">
            Chọn bài để học
          </Link>
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile label="Điểm trung bình (có trọng số)" value={profile.weightedOverall !== null ? String(Math.round(profile.weightedOverall)) : "-"} hero />
            <StatTile label="Số buổi tập" value={String(profile.sessionCount)} sub={`Tổng ${formatDuration(profile.totalPracticeSec)}`} />
            <StatTile
              label="Tốc độ cao nhất đạt chuẩn"
              value={profile.tempo.maxTempoFactor !== null ? `${Math.round(profile.tempo.maxTempoFactor * 100)}%` : "-"}
              sub={`Buổi đạt ≥ ${profile.tempo.successThreshold} điểm`}
            />
            <StatTile
              label="Đúng ngón gợi ý"
              value={profile.fingering?.accuracy != null ? `${Math.round(profile.fingering.accuracy * 100)}%` : "-"}
              sub={profile.fingering ? `${profile.fingering.correct}/${profile.fingering.attempts} nốt có camera` : "Bật camera để đo"}
            />
          </div>

          {recs.length > 0 && (
            <section>
              <h2 className="font-display text-xl text-ink">Gợi ý luyện tập hôm nay</h2>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                {recs.map((r, i) => {
                  const q = new URLSearchParams({
                    start: String(r.rangeStart),
                    end: String(r.rangeEnd),
                    tempo: String(r.tempoFactor),
                    difficulty: r.difficulty,
                    mode: r.mode,
                  });
                  return (
                    <article key={`${r.kind}-${r.songId}-${i}`} className="card flex flex-col gap-3 p-5">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand">{KIND_LABEL[r.kind] ?? r.kind}</span>
                        <span className="truncate text-sm font-semibold">{r.title}</span>
                      </div>
                      <p className="text-sm leading-relaxed text-ink">{r.reason}</p>
                      <div className="flex items-center justify-between text-xs text-ink-muted">
                        <span>
                          {DIFF_VI[r.difficulty]} · {Math.round(r.tempoFactor * 100)}% · {r.mode === "wait" ? "Chờ nốt" : "Chấm điểm"}
                        </span>
                        <Link href={`/learn/${encodeURIComponent(r.songId)}?${q.toString()}`} className="rounded-full bg-mint px-3 py-1.5 text-xs font-bold text-brand hover:bg-mint-hover">
                          Luyện ngay
                          <ArrowRight className="ml-1 inline-block size-3.5 align-[-0.15em]" aria-hidden />
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          <section className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg text-ink">Điểm theo buổi tập</h2>
              <button onClick={() => setTableView((v) => !v)} className="rounded-full border border-line px-2.5 py-1 text-xs text-ink hover:bg-surface-2">
                {tableView ? "Xem biểu đồ" : "Xem dạng bảng"}
              </button>
            </div>
            <div className="mt-3">
              {tableView ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs text-ink-muted">
                      <tr>
                        <th className="py-1.5 pr-3 font-medium">Ngày</th>
                        <th className="py-1.5 pr-3 font-medium">Bài · độ khó · tốc độ</th>
                        <th className="py-1.5 text-right font-medium">Điểm</th>
                      </tr>
                    </thead>
                    <tbody style={{ fontVariantNumeric: "tabular-nums" }}>
                      {points.map((p, i) => (
                        <tr key={i} className="border-t border-line">
                          <td className="py-1.5 pr-3 text-ink-muted">{p.label}</td>
                          <td className="py-1.5 pr-3 text-ink">{p.detail}</td>
                          <td className="py-1.5 text-right font-semibold">{Math.round(p.value)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <ScoreLineChart points={points} title="Điểm tổng mỗi buổi tập, cũ đến mới" />
              )}
            </div>
          </section>

          <div className="grid gap-4 lg:grid-cols-3">
            <section className="card p-5">
              <h2 className="font-display text-lg text-ink">Nhịp & hai tay</h2>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <StatTile label="Tay phải" value={right?.accuracy != null ? `${Math.round(right.accuracy * 100)}%` : "-"} sub={right ? `${right.attempts} nốt` : undefined} />
                <StatTile label="Tay trái" value={left?.accuracy != null ? `${Math.round(left.accuracy * 100)}%` : "-"} sub={left ? `${left.attempts} nốt` : undefined} />
                <StatTile label="Đúng nhịp" value={profile.timing.onTimeRatio != null ? `${Math.round(profile.timing.onTimeRatio * 100)}%` : "-"} />
                <StatTile label="Độ đều tay" value={profile.timing.steadiness != null ? `±${Math.round(profile.timing.steadiness * 1000)} ms` : "-"} />
              </div>
              <p className="mt-3 text-sm text-ink">
                <Timer className="mr-1.5 inline-block size-4 align-[-0.2em]" aria-hidden />
                {tendencyText}
              </p>
            </section>
            <section className="card p-5">
              <h2 className="font-display text-lg text-ink">Theo cao độ</h2>
              <div className="mt-3">
                <MasteryBarChart rows={toRows(profile.skills.pitchClass)} title="Mức thành thạo theo cao độ" />
              </div>
            </section>
            <section className="card flex flex-col gap-5 p-5">
              <div>
                <h2 className="font-display text-lg text-ink">Theo quãng nhảy</h2>
                <div className="mt-3">
                  <MasteryBarChart rows={toRows(profile.skills.interval)} title="Mức thành thạo theo quãng nhảy" />
                </div>
              </div>
              <div>
                <h2 className="font-display text-lg text-ink">Theo trường độ</h2>
                <div className="mt-3">
                  <MasteryBarChart rows={toRows(profile.skills.rhythm)} title="Mức thành thạo theo trường độ nốt" />
                </div>
              </div>
            </section>
          </div>

          {profile.weakestSkills.length > 0 && (
            <section className="card p-5">
              <h2 className="font-display text-lg text-ink">Điểm yếu cần chú ý</h2>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {profile.weakestSkills.map((s) => (
                  <li key={s.skill} className="rounded-full border border-line px-3 py-2 text-sm">
                    <span className="font-semibold">{s.label}</span>
                    <span className="ml-2 text-ink-muted">
                      {Math.round(s.mastery * 100)}% · {s.correct}/{s.attempts}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <EmailVerifyCard />
      <PracticeReminderCard />
      <ChangePasswordCard />
    </div>
    </>
  );
}

function StatTile({ label, value, sub, hero }: { label: string; value: string; sub?: string; hero?: boolean }) {
  return (
    <div className="rounded-2xl border border-line bg-surface-2 px-4 py-3">
      <p className="text-xs text-ink-muted">{label}</p>
      <p className={`mt-1 font-semibold text-ink ${hero ? "text-5xl" : "text-2xl"}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-ink-muted">{sub}</p>}
    </div>
  );
}
