"use client";

import { Archive, ArrowLeft, CircleCheck, Plus, Save, UserMinus } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/api/auth";
import { apiFetch, ApiError } from "@/lib/api/client";
import { errorMessage, toast } from "@/lib/state/toastStore";
import {
  archiveAssignment,
  commentResult,
  createAssignment,
  DIFFICULTY_LABEL,
  getClass,
  HAND_LABEL,
  isQuotaFull,
  listAssignments,
  listResults,
  listStudents,
  quotaText,
  removeStudent,
  type Assignment,
  type AssignmentResult,
  type ClassRoom,
  type ClassStudent,
  type Difficulty,
  type HandFilter,
} from "@/lib/api/classes";
import { PageHero } from "@/components/layout/PageHero";
import { SignInRequired } from "@/components/layout/SignInRequired";

interface SongSummary {
  id: string;
  title: string;
  artist?: string | null;
  isPublic?: boolean;
}

const DIFFICULTIES: Difficulty[] = ["easy", "normal", "hard"];
const HANDS: HandFilter[] = ["both", "right", "left"];
const TEMPOS = [0.5, 0.6, 0.7, 0.8, 0.9, 1.0];

export default function ClassDetailClient({ classId }: { classId: string }) {
  const { user } = useAuth();
  const [room, setRoom] = useState<ClassRoom | null>(null);
  const [students, setStudents] = useState<ClassStudent[] | null>(null);
  const [assignments, setAssignments] = useState<Assignment[] | null>(null);
  const [songs, setSongs] = useState<SongSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [openResults, setOpenResults] = useState<string | null>(null);

  const reloadAssignments = useCallback(() => {
    listAssignments(classId)
      .then(setAssignments)
      .catch(() => setAssignments([]));
  }, [classId]);

  const reloadStudents = useCallback(() => {
    listStudents(classId)
      .then(setStudents)
      .catch(() => setStudents([]));
  }, [classId]);

  useEffect(() => {
    if (!user) return;
    getClass(classId)
      .then(setRoom)
      .catch((e: unknown) => setError(e instanceof ApiError ? e.message : String(e)));
    reloadStudents();
    reloadAssignments();
    apiFetch<SongSummary[]>("/songs")
      .then(setSongs)
      .catch(() => setSongs([]));
  }, [user, classId, reloadAssignments, reloadStudents]);

  async function kick(s: ClassStudent) {
    if (!window.confirm(`Xóa ${s.email ?? s.userId} khỏi lớp? Kết quả đã ghi nhận vẫn được giữ.`)) return;
    try {
      await removeStudent(classId, s.userId);
      toast.success(`Đã xóa ${s.email ?? s.userId} khỏi lớp.`);
      reloadStudents();
      getClass(classId).then(setRoom).catch(() => undefined);
    } catch (e: unknown) {
      const msg = errorMessage(e);
      setError(msg);
      toast.error(`Không xóa được học sinh: ${msg}`);
    }
  }

  if (!user) {
    return <SignInRequired title="Lớp tôi dạy" reason="Đăng nhập bằng tài khoản giáo viên mà trung tâm đã cấp." next={`/teach/${classId}`} />;
  }

  return (
    <>
    <PageHero
      kicker="Lớp tôi dạy"
      title={room?.name ?? "Đang tải..."}
      subtitle={[room?.orgName, room?.description].filter(Boolean).join(" · ") || undefined}
      actions={
        room?.joinCode ? (
          <div className="rounded-2xl border border-white/20 bg-white/10 px-5 py-2.5 text-center">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-mint">Mã vào lớp</p>
            <p className="font-mono text-2xl tracking-[0.25em] text-white">{room.joinCode}</p>
          </div>
        ) : undefined
      }
    />
    <div className="mx-auto w-full max-w-7xl px-5 py-6">
      <Link href="/teach" className="inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-brand">
        <ArrowLeft className="size-4" aria-hidden />
        Tất cả lớp
      </Link>

      {error && (
        <p className="mt-4 rounded-xl border border-red-400/20 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>
      )}


      <NewAssignment classId={classId} songs={songs} onCreated={reloadAssignments} onError={setError} />

      <section className="mt-8">
        <h2 className="font-display text-xl text-ink">Bài đã giao</h2>
        {assignments === null ? (
          <div className="mt-4 space-y-3">
            {[0, 1].map((i) => (
              <div key={i} className="card h-24 animate-pulse" />
            ))}
          </div>
        ) : assignments.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-line px-5 py-8 text-center text-sm text-ink-muted">
            Chưa giao bài nào.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {assignments.map((a) => (
              <li key={a.id} className="card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-display text-lg text-ink">{a.title}</h3>
                    <p className="mt-1 text-sm text-ink-muted">{a.songTitle ?? a.songId}</p>
                    <p className="mt-2 text-xs text-ink-muted">
                      {DIFFICULTY_LABEL[a.difficulty]} · {HAND_LABEL[a.hand]} · từ {Math.round(a.minTempo * 100)}% tốc
                      độ · đạt {Math.round(a.targetScore)} điểm
                      {a.dueAt ? ` · hạn ${new Date(a.dueAt).toLocaleDateString("vi-VN")}` : ""}
                    </p>
                    {a.instructions && <p className="mt-2 text-sm text-ink">{a.instructions}</p>}
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      onClick={() => setOpenResults(openResults === a.id ? null : a.id)}
                      className="rounded-full border border-line px-3 py-2 text-sm text-ink hover:bg-surface-2"
                    >
                      {openResults === a.id ? "Ẩn kết quả" : "Xem kết quả"}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!window.confirm(`Lưu trữ bài "${a.title}"? Học sinh sẽ không thấy bài này nữa.`)) return;
                        try {
                          await archiveAssignment(classId, a.id);
                          toast.success(`Đã lưu trữ bài "${a.title}".`);
                          reloadAssignments();
                        } catch (e: unknown) {
                          const msg = errorMessage(e);
                          setError(msg);
                          toast.error(`Không lưu trữ được bài: ${msg}`);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-2 text-sm text-ink-muted hover:bg-surface-2"
                    >
                      <Archive className="size-4" aria-hidden />
                      Lưu trữ
                    </button>
                  </div>
                </div>
                {openResults === a.id && <ResultsTable classId={classId} assignmentId={a.id} onError={setError} />}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-xl text-ink">Học sinh trong lớp</h2>
          {room?.joinCode && room.studentsPerTeacher != null && (
            <p
              data-testid="class-quota"
              className={`text-sm ${isQuotaFull(room.teacherStudentCount, room.studentsPerTeacher) ? "font-semibold text-amber-700" : "text-ink-muted"}`}
            >
              Học sinh của giáo viên (mọi lớp đang mở): {quotaText(room.teacherStudentCount, room.studentsPerTeacher)}
              {isQuotaFull(room.teacherStudentCount, room.studentsPerTeacher) && " - đã đủ, không nhận thêm"}
            </p>
          )}
        </div>
        {students === null ? (
          <div className="card mt-4 h-24 animate-pulse" />
        ) : students.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-line px-5 py-8 text-center text-sm text-ink-muted">
            Chưa có học sinh. Đưa mã lớp ở trên cho các em để vào.
          </p>
        ) : (
          <ul className="card mt-4 divide-y divide-line">
            {students.map((s) => (
              <li key={s.userId} className="flex items-center justify-between gap-4 px-5 py-3">
                <div>
                  <p className="text-sm text-ink">{s.email ?? `Tài khoản ${s.userId}`}</p>
                  <p className="text-xs text-ink-muted">
                    Vào lớp {new Date(s.joinedAt).toLocaleDateString("vi-VN")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => kick(s)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs text-ink-muted hover:bg-surface-2"
                >
                  <UserMinus className="size-3.5" aria-hidden />
                  Xóa khỏi lớp
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
    </>
  );
}

function NewAssignment({
  classId,
  songs,
  onCreated,
  onError,
}: {
  classId: string;
  songs: SongSummary[];
  onCreated: () => void;
  onError: (msg: string) => void;
}) {
  const [open, setOpen] = useState(false);
  // Không đặt mặc định bằng effect: giá trị rỗng nghĩa là "chưa chọn", khi render thì lấy bài đầu danh sách.
  const [songId, setSongId] = useState("");
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [difficulty, setDifficulty] = useState<Difficulty>("easy");
  const [hand, setHand] = useState<HandFilter>("both");
  const [targetScore, setTargetScore] = useState(80);
  const [minTempo, setMinTempo] = useState(0.8);
  const [dueAt, setDueAt] = useState("");
  const [saving, setSaving] = useState(false);

  const chosenSongId = songId || songs[0]?.id || "";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await createAssignment(classId, {
        songId: chosenSongId,
        title: title.trim() || (songs.find((s) => s.id === chosenSongId)?.title ?? "Bài luyện"),
        instructions: instructions.trim() || null,
        difficulty,
        hand,
        targetScore,
        minTempo,
        // <input type="datetime-local"> cho giờ địa phương; đổi sang chuẩn UTC cho máy chủ.
        dueAt: dueAt ? new Date(dueAt).toISOString() : null,
      });
      toast.success("Đã giao bài cho lớp. Học sinh nhận được thư báo.");
      setTitle("");
      setInstructions("");
      setDueAt("");
      setOpen(false);
      onCreated();
    } catch (err: unknown) {
      const msg = errorMessage(err);
      onError(msg);
      toast.error(`Không giao được bài: ${msg}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mt-6 card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg text-ink">Giao bài mới</h2>
          <p className="mt-1 text-sm text-ink-muted">
            Bài riêng tư của bạn cũng giao được: học sinh trong lớp mở được bài đó mà bài vẫn không công khai.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-2 rounded-full bg-mint px-4 py-2.5 text-sm font-bold text-brand hover:bg-mint-hover"
        >
          <Plus className="size-4" aria-hidden />
          {open ? "Đóng" : "Giao bài"}
        </button>
      </div>

      {open && (
        <form onSubmit={submit} className="mt-5 grid gap-4 border-t border-line pt-5 md:grid-cols-2">
          <label className="block">
            <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Bài hát</span>
            <select
              value={chosenSongId}
              onChange={(e) => setSongId(e.target.value)}
              required
              className="mt-1 w-full rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-ink"
            >
              {songs.length === 0 && <option value="">Chưa có bài nào trong thư viện</option>}
              {songs.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                  {s.isPublic === false ? " (riêng tư)" : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Tên bài giao</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Tuần 1: hai tay chậm"
              maxLength={200}
              className="mt-1 w-full rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-ink"
            />
          </label>

          <label className="block md:col-span-2">
            <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">
              Dặn dò cho học sinh
            </span>
            <textarea
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              rows={2}
              maxLength={4000}
              placeholder="Chú ý ngón 1 khi luồn ở ô nhịp 5, giữ đều phách."
              className="mt-1 w-full rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-ink"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Độ khó</span>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as Difficulty)}
                className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink"
              >
                {DIFFICULTIES.map((d) => (
                  <option key={d} value={d}>
                    {DIFFICULTY_LABEL[d]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Tay</span>
              <select
                value={hand}
                onChange={(e) => setHand(e.target.value as HandFilter)}
                className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink"
              >
                {HANDS.map((h) => (
                  <option key={h} value={h}>
                    {HAND_LABEL[h]}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <label className="block">
              <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Điểm đạt</span>
              <input
                type="number"
                min={0}
                max={100}
                value={targetScore}
                onChange={(e) => setTargetScore(Number(e.target.value))}
                className="mt-1 w-full rounded-full border border-line bg-surface px-3 py-2.5 text-sm text-ink"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Tốc độ</span>
              <select
                value={minTempo}
                onChange={(e) => setMinTempo(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink"
              >
                {TEMPOS.map((t) => (
                  <option key={t} value={t}>
                    {Math.round(t * 100)}%
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Hạn nộp</span>
              <input
                type="datetime-local"
                value={dueAt}
                onChange={(e) => setDueAt(e.target.value)}
                className="mt-1 w-full rounded-full border border-line bg-surface px-3 py-2.5 text-sm text-ink"
              />
            </label>
          </div>

          <div className="md:col-span-2">
            <p className="text-xs text-ink-muted">
              Học sinh được tính đạt khi chơi ở chế độ chấm điểm, đúng độ khó và tay được giao, không chậm hơn tốc độ
              tối thiểu, đủ điểm và chơi gần hết bài. Chế độ chờ nốt không tính vì chế độ đó dừng chờ nên không đo
              được nhịp.
            </p>
            <button
              type="submit"
              disabled={saving || !chosenSongId}
              className="mt-3 inline-flex items-center gap-2 rounded-full bg-mint px-4 py-2.5 text-sm font-bold text-brand hover:bg-mint-hover disabled:opacity-60"
            >
              <Save className="size-4" aria-hidden />
              {saving ? "Đang lưu..." : "Giao bài"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function ResultsTable({
  classId,
  assignmentId,
  onError,
}: {
  classId: string;
  assignmentId: string;
  onError: (msg: string) => void;
}) {
  const [rows, setRows] = useState<AssignmentResult[] | null>(null);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [savingId, setSavingId] = useState<number | null>(null);

  useEffect(() => {
    listResults(classId, assignmentId)
      .then((list) => {
        setRows(list);
        setDrafts(Object.fromEntries(list.map((r) => [r.userId, r.teacherComment ?? ""])));
      })
      .catch(() => setRows([]));
  }, [classId, assignmentId]);

  async function save(userId: number) {
    setSavingId(userId);
    try {
      const updated = await commentResult(classId, assignmentId, userId, drafts[userId] ?? "");
      setRows((prev) => (prev ?? []).map((r) => (r.userId === userId ? { ...r, ...updated } : r)));
      toast.success("Đã lưu nhận xét.");
    } catch (e: unknown) {
      const msg = errorMessage(e);
      onError(msg);
      toast.error(`Không lưu được nhận xét: ${msg}`);
    } finally {
      setSavingId(null);
    }
  }

  if (rows === null) return <div className="mt-4 h-20 animate-pulse rounded-xl bg-surface-2" />;
  if (rows.length === 0) return <p className="mt-4 text-sm text-ink-muted">Lớp chưa có học sinh nào.</p>;

  const passedCount = rows.filter((r) => r.passed).length;

  return (
    <div className="mt-5 border-t border-line pt-5">
      <p className="text-sm text-ink-muted">
        Đã đạt <strong className="text-ink">{passedCount}</strong>/{rows.length} học sinh.
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[46rem] border-collapse text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-[0.14em] text-ink-muted">
              <th className="py-2 pr-3 font-semibold">Học sinh</th>
              <th className="py-2 pr-3 font-semibold">Trạng thái</th>
              <th className="py-2 pr-3 font-semibold">Số lần luyện</th>
              <th className="py-2 pr-3 font-semibold">Điểm cao nhất</th>
              <th className="py-2 pr-3 font-semibold">Lần gần nhất</th>
              <th className="py-2 font-semibold">Nhận xét</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.userId} className="align-top">
                <td className="py-3 pr-3 text-ink">{r.studentEmail ?? `Tài khoản ${r.userId}`}</td>
                <td className="py-3 pr-3">
                  {r.passed ? (
                    <span className="inline-flex items-center gap-1 text-mint-ink">
                      <CircleCheck className="size-4" aria-hidden />
                      Đạt
                    </span>
                  ) : r.attempts > 0 ? (
                    <span className="text-ink-muted">Đang luyện</span>
                  ) : (
                    <span className="text-ink-muted">Chưa luyện</span>
                  )}
                </td>
                <td className="py-3 pr-3 tabular-nums text-ink">{r.attempts}</td>
                <td className="py-3 pr-3 tabular-nums text-ink">{r.attempts > 0 ? Math.round(r.bestOverall) : "-"}</td>
                <td className="py-3 pr-3 text-ink-muted">
                  {r.lastAttemptAt ? new Date(r.lastAttemptAt).toLocaleDateString("vi-VN") : "-"}
                </td>
                <td className="py-3">
                  <div className="flex gap-2">
                    <input
                      value={drafts[r.userId] ?? ""}
                      onChange={(e) => setDrafts((d) => ({ ...d, [r.userId]: e.target.value }))}
                      maxLength={2000}
                      placeholder="Nhận xét cho em này"
                      className="w-full min-w-48 rounded-full border border-line bg-surface px-3 py-1.5 text-sm text-ink"
                    />
                    <button
                      type="button"
                      onClick={() => save(r.userId)}
                      disabled={savingId === r.userId}
                      className="shrink-0 rounded-full border border-line px-3 py-1.5 text-xs text-ink hover:bg-surface-2 disabled:opacity-60"
                    >
                      Lưu
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
