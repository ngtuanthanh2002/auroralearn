"use client";

import { ArrowRight, BookOpen, Plus, Users } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/api/auth";
import { getBillingMe, type UploadSource } from "@/lib/api/billing";
import { ApiError } from "@/lib/api/client";
import { errorMessage, toast } from "@/lib/state/toastStore";
import { createClass, isQuotaFull, listClasses, listOrgs, quotaText, type ClassRoom, type Org } from "@/lib/api/classes";
import { PageHero } from "@/components/layout/PageHero";
import { PAGE_HERO } from "@/lib/pageHeroes";
import { SignInRequired } from "@/components/layout/SignInRequired";

export default function TeachClient() {
  const { user } = useAuth();
  const [rooms, setRooms] = useState<ClassRoom[] | null>(null);
  const [orgs, setOrgs] = useState<Org[] | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [orgId, setOrgId] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const reload = useCallback(() => {
    listClasses()
      .then((r) => setRooms(r.teaching))
      .catch((e: unknown) => {
        setRooms([]);
        setLoadError(e instanceof ApiError ? e.message : String(e));
      });
  }, []);

  useEffect(() => {
    if (!user) return;
    reload();
    listOrgs()
      .then((list) => {
        // Chỉ trường còn hiệu lực và mình có quyền dạy mới tạo lớp được.
        const usable = list.filter((o) => o.active && (o.myRole === "teacher" || o.myRole === "owner"));
        setOrgs(usable);
        if (usable.length > 0) setOrgId(usable[0].id);
      })
      .catch(() => setOrgs([]));
  }, [user, reload]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const room = await createClass(orgId, name.trim(), description.trim() || undefined);
      toast.success(`Đã tạo lớp "${room.name}". Mã vào lớp: ${room.joinCode}.`);
      setName("");
      setDescription("");
      reload();
    } catch (err: unknown) {
      const msg = errorMessage(err);
      setError(msg);
      toast.error(`Không tạo được lớp: ${msg}`);
    } finally {
      setCreating(false);
    }
  }

  if (!user) {
    return <SignInRequired title="Lớp tôi dạy" subtitle="Tạo lớp, giao bài và theo dõi kết quả của học sinh." reason="Đăng nhập bằng tài khoản giáo viên mà trung tâm đã cấp." next="/teach" />;
  }

  return (
    <>
    <PageHero
      {...PAGE_HERO.teach}
      actions={
        <Link href="/classes" className="btn-pill btn-outline-light">
          Lớp tôi học
        </Link>
      }
    />
    <div className="mx-auto w-full max-w-7xl px-5 py-8">

      {loadError && (
        <p className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-700">{loadError}</p>
      )}

      <section className="mt-6 card p-5">
        <h2 className="font-display text-lg text-ink">Tạo lớp mới</h2>
        {orgs !== null && orgs.length === 0 ? (
          <p className="mt-2 text-sm text-ink-muted">
            Tài khoản của bạn chưa thuộc trung tâm nào đang trong thời hạn gói Education, hoặc chưa được cấp quyền giáo viên. Quản trị
            viên của trung tâm cần thêm bạn vào danh sách giáo viên trước.
          </p>
        ) : (
          <form onSubmit={submit} className="mt-4 grid gap-3 md:grid-cols-[1fr_1fr_auto]">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted" htmlFor="class-name">
                Tên lớp
              </label>
              <input
                id="class-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Piano cơ bản K19"
                required
                maxLength={200}
                className="mt-1 w-full rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-ink"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted" htmlFor="class-desc">
                Ghi chú (không bắt buộc)
              </label>
              <input
                id="class-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Học kì 1, thứ 3 và thứ 5"
                maxLength={2000}
                className="mt-1 w-full rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-ink"
              />
            </div>
            <div className="flex items-end gap-3">
              {orgs !== null && orgs.length > 1 && (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted" htmlFor="class-org">
                    Trung tâm
                  </label>
                  <select
                    id="class-org"
                    value={orgId}
                    onChange={(e) => setOrgId(e.target.value)}
                    className="mt-1 rounded-full border border-line bg-surface px-3 py-2.5 text-sm text-ink"
                  >
                    {orgs.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <button
                type="submit"
                disabled={creating || !orgId || name.trim().length === 0}
                className="inline-flex h-11 items-center gap-2 rounded-full bg-mint px-4 text-sm font-bold text-brand hover:bg-mint-hover disabled:opacity-60"
              >
                <Plus className="size-4" aria-hidden />
                {creating ? "Đang tạo..." : "Tạo lớp"}
              </button>
            </div>
          </form>
        )}
        {error && <p className="mt-3 text-sm text-rose-700">{error}</p>}
      </section>

      <OrgUploadQuota />
      <StudentQuota rooms={rooms} />

      <section className="mt-8">
        <h2 className="font-display text-xl text-ink">Danh sách lớp</h2>
        {rooms === null ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="card h-36 animate-pulse" />
            ))}
          </div>
        ) : rooms.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-line px-5 py-8 text-center text-sm text-ink-muted">
            Chưa có lớp nào.
          </p>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {rooms.map((r) => (
              <article key={r.id} className="card group relative p-5 transition hover:border-brand/40">
                <Link href={`/teach/${encodeURIComponent(r.id)}`} className="absolute inset-0" aria-label={`Mở lớp ${r.name}`} />
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-display text-lg text-ink">{r.name}</h3>
                  {r.archived && (
                    <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] text-ink-muted">Đã đóng</span>
                  )}
                </div>
                <p className="mt-1 text-sm text-ink-muted">{r.orgName ?? ""}</p>
                {r.joinCode && (
                  <p className="mt-3 text-xs text-ink-muted">
                    Mã lớp:{" "}
                    <span className="font-mono text-base tracking-[0.2em] text-brand">{r.joinCode}</span>
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-4 text-xs text-ink-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="size-3.5" aria-hidden />
                    {r.studentCount ?? 0} học sinh
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <BookOpen className="size-3.5" aria-hidden />
                    {r.assignmentCount ?? 0} bài giao
                  </span>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand">
                  Mở lớp
                  <ArrowRight className="size-4 transition group-hover:translate-x-0.5" aria-hidden />
                </span>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
    </>
  );
}

/** Lượt tải bài tháng này của trung tâm, dùng chung cho mọi giáo viên (khách 2026-11-19: 50 lượt mỗi tháng). */
function OrgUploadQuota() {
  const [src, setSrc] = useState<UploadSource | null>(null);
  useEffect(() => {
    let alive = true;
    getBillingMe()
      .then((me) => alive && setSrc(me.usage.uploadSources?.find((s) => s.kind === "org") ?? null))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  if (!src) return null;
  const unlimited = src.quota < 0;
  const full = !unlimited && src.remaining <= 0;
  return (
    <p
      className={`mt-6 rounded-2xl border px-4 py-3 text-sm ${full ? "border-amber-300 bg-amber-50 text-amber-800" : "border-line bg-white text-ink"}`}
      data-testid="org-upload-quota"
    >
      {unlimited ? (
        "Trung tâm không giới hạn lượt tải bài."
      ) : (
        <>
          Lượt tải bài của trung tâm tháng này: đã dùng <strong>{src.used}</strong>/{src.quota}, dùng chung cho mọi giáo viên.
          Cấp lại vào đầu tháng sau, không cộng dồn. Giao lại bài đã xử lý cho lớp khác không tốn thêm lượt.
        </>
      )}
    </p>
  );
}

/** Hạn mức học sinh của giáo viên theo từng trường (gói B2B: mỗi giáo viên tối đa N học sinh, cộng mọi lớp đang mở). */
function StudentQuota({ rooms }: { rooms: ClassRoom[] | null }) {
  if (!rooms) return null;
  const byOrg = new Map<string, ClassRoom>();
  for (const r of rooms) if (!byOrg.has(r.orgId)) byOrg.set(r.orgId, r);
  if (byOrg.size === 0) return null;
  return (
    <section className="mt-6 grid gap-3 sm:grid-cols-2" aria-label="Hạn mức học sinh">
      {[...byOrg.values()].map((r) => {
        const used = r.teacherStudentCount ?? 0;
        const limit = r.studentsPerTeacher ?? 0;
        const full = isQuotaFull(used, limit);
        return (
          <div
            key={r.orgId}
            className={`card p-4 ${full ? "border-amber-300 bg-amber-50" : ""}`}
            data-testid="student-quota"
          >
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">
              Học sinh của bạn{r.orgName ? ` ở ${r.orgName}` : ""}
            </p>
            <p className="mt-1 font-display text-2xl text-ink">{quotaText(used, limit)}</p>
            {limit > 0 && (
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                <div
                  className={`h-full rounded-full ${full ? "bg-amber-500" : "bg-mint"}`}
                  style={{ width: `${Math.min(100, (used / limit) * 100)}%` }}
                />
              </div>
            )}
            <p className={`mt-2 text-xs ${full ? "text-amber-800" : "text-ink-muted"}`}>
              {full
                ? "Đã đủ hạn mức của gói: học sinh mới nhập mã lớp sẽ bị từ chối. Lưu trữ lớp cũ hoặc xóa bớt học sinh để mở chỗ."
                : "Tính trên mọi lớp đang mở của bạn, một học sinh học nhiều lớp chỉ tính một lần."}
            </p>
          </div>
        );
      })}
    </section>
  );
}
