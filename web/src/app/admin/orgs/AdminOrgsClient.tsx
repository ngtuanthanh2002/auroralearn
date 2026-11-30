"use client";

import { BuildingComplex, Plus, UserMinus, UserPlus } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/api/auth";
import { formatDate, formatDong } from "@/lib/api/billing";
import { ApiError } from "@/lib/api/client";
import {
  addOrgMember,
  createOrg,
  isQuotaFull,
  listOrgMembers,
  listOrgs,
  quotaText,
  removeOrgMember,
  ROLE_LABEL,
  updateOrgLimits,
  type Org,
  type OrgMember,
  type OrgRole,
} from "@/lib/api/classes";
import { PageHero } from "@/components/layout/PageHero";
import { PAGE_HERO } from "@/lib/pageHeroes";
import { SignInRequired } from "@/components/layout/SignInRequired";

const ROLES: OrgRole[] = ["owner", "teacher", "student"];

/** yyyy-mm-dd cho <input type="date">. */
function dateInput(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export default function AdminOrgsClient() {
  const { user } = useAuth();
  const [orgs, setOrgs] = useState<Org[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    listOrgs()
      .then(setOrgs)
      .catch((e: unknown) => {
        setOrgs([]);
        setError(e instanceof ApiError ? e.message : String(e));
      });
  }, []);

  useEffect(() => {
    if (user?.isAdmin) reload();
  }, [user, reload]);

  if (!user || !user.isAdmin) {
    return <SignInRequired title="Quản lý trung tâm" reason="Trang này chỉ dành cho quản trị viên hệ thống." next="/admin/orgs" adminOnly />;
  }

  return (
    <>
    <PageHero
      {...PAGE_HERO.adminOrgs}
      actions={
        <Link href="/pricing" className="btn-pill btn-outline-light">
          Bảng giá
        </Link>
      }
    />
    <div className="mx-auto w-full max-w-7xl px-5 py-8">

      {error && (
        <p className="mt-4 rounded-xl border border-red-400/20 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>
      )}

      <NewOrg onCreated={reload} onError={setError} />

      <section className="mt-8">
        <h2 className="font-display text-xl text-ink">Danh sách trung tâm</h2>
        {orgs === null ? (
          <div className="card mt-4 h-28 animate-pulse" />
        ) : orgs.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-line px-5 py-8 text-center text-sm text-ink-muted">
            Chưa có trung tâm nào.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {orgs.map((o) => (
              <article key={o.id} className="card p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h3 className="flex items-center gap-2 font-display text-lg text-ink">
                      <BuildingComplex className="size-4 text-brand" aria-hidden />
                      {o.name}
                    </h3>
                    <p className="mt-1 text-sm text-ink-muted">
                      Kì học {formatDate(o.termStart)} tới {formatDate(o.termEnd)} ·{" "}
                      {o.active ? "đang hiệu lực" : "hết hiệu lực"} · {o.memberCount ?? 0} thành viên
                      {o.seatLimit > 0 ? `/${o.seatLimit} chỗ` : " (không giới hạn chỗ)"}
                    </p>
                    <p className="mt-1 text-sm text-ink" data-testid="org-teacher-quota">
                      Giáo viên: <strong>{quotaText(o.teacherCount, o.teacherLimit)}</strong> · Mỗi giáo viên tối đa{" "}
                      <strong>{o.studentsPerTeacher > 0 ? `${o.studentsPerTeacher} học sinh` : "không giới hạn học sinh"}</strong>
                      {isQuotaFull(o.teacherCount, o.teacherLimit) && (
                        <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Đã đủ giáo viên</span>
                      )}
                      {" · "}
                      <strong>
                        {o.uploadQuotaMonthly ? `${o.uploadQuotaMonthly} lượt tải bài mỗi tháng` : "không giới hạn lượt tải bài"}
                      </strong>
                    </p>
                    {o.contactEmail && <p className="text-xs text-ink-muted">Liên hệ: {o.contactEmail}</p>}
                    {o.note && <p className="mt-2 text-sm text-ink">{o.note}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelected(selected === o.id ? null : o.id)}
                    className="rounded-full border border-line px-4 py-2.5 text-sm text-ink hover:bg-surface-2"
                  >
                    {selected === o.id ? "Ẩn thành viên" : "Thành viên"}
                  </button>
                </div>
                {selected === o.id && (
                  <>
                    <LimitsEditor org={o} onSaved={reload} onError={setError} />
                    <Members orgId={o.id} studentsPerTeacher={o.studentsPerTeacher} onChanged={reload} onError={setError} />
                  </>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
    </>
  );
}

function NewOrg({ onCreated, onError }: { onCreated: () => void; onError: (m: string) => void }) {
  const today = new Date();
  const inFourMonths = new Date(today.getTime() + 120 * 24 * 3600 * 1000);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [seatLimit, setSeatLimit] = useState(0);
  const [teacherLimit, setTeacherLimit] = useState(5);
  const [studentsPerTeacher, setStudentsPerTeacher] = useState(20);
  const [uploadQuotaMonthly, setUploadQuotaMonthly] = useState(50);
  const [termStart, setTermStart] = useState(dateInput(today));
  const [termEnd, setTermEnd] = useState(dateInput(inFourMonths));
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await createOrg({
        name: name.trim(),
        contactEmail: contactEmail.trim() || null,
        seatLimit,
        teacherLimit,
        studentsPerTeacher,
        uploadQuotaMonthly,
        termStart: new Date(`${termStart}T00:00:00`).toISOString(),
        termEnd: new Date(`${termEnd}T23:59:59`).toISOString(),
        note: note.trim() || null,
      });
      setName("");
      setContactEmail("");
      setNote("");
      setOpen(false);
      onCreated();
    } catch (err: unknown) {
      onError(err instanceof ApiError ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mt-6 card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg text-ink">Mở tài khoản trung tâm</h2>
          <p className="mt-1 text-sm text-ink-muted">
            Gói Education {formatDong(1_390_000)} mỗi tháng. Trong thời hạn hợp đồng, giáo viên tạo lớp và giao bài, học sinh luyện bài được giao.
            Không có trợ lý AI.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-2 rounded-full bg-mint px-4 py-2.5 text-sm font-bold text-brand hover:bg-mint-hover"
        >
          <Plus className="size-4" aria-hidden />
          {open ? "Đóng" : "Thêm trung tâm"}
        </button>
      </div>

      {open && (
        <form onSubmit={submit} className="mt-5 grid gap-4 border-t border-line pt-5 md:grid-cols-2">
          <label className="block">
            <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Tên trung tâm</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={200}
              placeholder="Tên trung tâm theo hợp đồng"
              className="mt-1 w-full rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-ink"
            />
          </label>
          <label className="block">
            <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">
              Email liên hệ
            </span>
            <input
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              maxLength={254}
              className="mt-1 w-full rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-ink"
            />
          </label>
          <div className="grid grid-cols-3 gap-3">
            <label className="block">
              <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Bắt đầu</span>
              <input
                type="date"
                value={termStart}
                onChange={(e) => setTermStart(e.target.value)}
                required
                className="mt-1 w-full rounded-full border border-line bg-surface px-3 py-2.5 text-sm text-ink"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Kết thúc</span>
              <input
                type="date"
                value={termEnd}
                onChange={(e) => setTermEnd(e.target.value)}
                required
                className="mt-1 w-full rounded-full border border-line bg-surface px-3 py-2.5 text-sm text-ink"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Số chỗ</span>
              <input
                type="number"
                min={0}
                value={seatLimit}
                onChange={(e) => setSeatLimit(Number(e.target.value))}
                className="mt-1 w-full rounded-full border border-line bg-surface px-3 py-2.5 text-sm text-ink"
              />
            </label>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <label className="block">
              <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Số giáo viên</span>
              <input
                type="number"
                min={0}
                value={teacherLimit}
                onChange={(e) => setTeacherLimit(Number(e.target.value))}
                className="mt-1 w-full rounded-full border border-line bg-surface px-3 py-2.5 text-sm text-ink"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">
                Học sinh mỗi giáo viên
              </span>
              <input
                type="number"
                min={0}
                value={studentsPerTeacher}
                onChange={(e) => setStudentsPerTeacher(Number(e.target.value))}
                className="mt-1 w-full rounded-full border border-line bg-surface px-3 py-2.5 text-sm text-ink"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">
                Lượt tải bài mỗi tháng
              </span>
              <input
                type="number"
                min={0}
                value={uploadQuotaMonthly}
                onChange={(e) => setUploadQuotaMonthly(Number(e.target.value))}
                className="mt-1 w-full rounded-full border border-line bg-surface px-3 py-2.5 text-sm text-ink"
              />
            </label>
          </div>
          <label className="block">
            <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">
              Ghi chú hợp đồng
            </span>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={2000}
              placeholder="Hợp đồng số ..., kì 1 năm học 2026-2027"
              className="mt-1 w-full rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-ink"
            />
          </label>
          <div className="md:col-span-2">
            <p className="text-xs text-ink-muted">
              Gói Education mặc định 5 giáo viên, mỗi giáo viên 20 học sinh. Ô nào để 0 nghĩa là không giới hạn.
            </p>
            <button
              type="submit"
              disabled={saving || name.trim().length === 0}
              className="mt-3 rounded-full bg-mint px-4 py-2.5 text-sm font-bold text-brand hover:bg-mint-hover disabled:opacity-60"
            >
              {saving ? "Đang lưu..." : "Mở tài khoản trung tâm"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function LimitsEditor({ org, onSaved, onError }: { org: Org; onSaved: () => void; onError: (m: string) => void }) {
  const [teacherLimit, setTeacherLimit] = useState(org.teacherLimit);
  const [studentsPerTeacher, setStudentsPerTeacher] = useState(org.studentsPerTeacher);
  const [uploadQuotaMonthly, setUploadQuotaMonthly] = useState(org.uploadQuotaMonthly ?? 50);
  const [saving, setSaving] = useState(false);
  const changed =
    teacherLimit !== org.teacherLimit ||
    studentsPerTeacher !== org.studentsPerTeacher ||
    uploadQuotaMonthly !== (org.uploadQuotaMonthly ?? 50);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await updateOrgLimits(org.id, { teacherLimit, studentsPerTeacher, uploadQuotaMonthly });
      onSaved();
    } catch (err: unknown) {
      onError(err instanceof ApiError ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="mt-5 flex flex-wrap items-end gap-3 border-t border-line pt-5">
      <label className="block">
        <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Số giáo viên</span>
        <input
          type="number"
          min={0}
          value={teacherLimit}
          onChange={(e) => setTeacherLimit(Number(e.target.value))}
          className="mt-1 w-32 rounded-full border border-line bg-surface px-3 py-2.5 text-sm text-ink"
        />
      </label>
      <label className="block">
        <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Học sinh mỗi giáo viên</span>
        <input
          type="number"
          min={0}
          value={studentsPerTeacher}
          onChange={(e) => setStudentsPerTeacher(Number(e.target.value))}
          className="mt-1 w-32 rounded-full border border-line bg-surface px-3 py-2.5 text-sm text-ink"
        />
      </label>
      <label className="block">
        <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Lượt tải bài mỗi tháng</span>
        <input
          type="number"
          min={0}
          value={uploadQuotaMonthly}
          onChange={(e) => setUploadQuotaMonthly(Number(e.target.value))}
          className="mt-1 w-32 rounded-full border border-line bg-surface px-3 py-2.5 text-sm text-ink"
        />
      </label>
      <button
        type="submit"
        disabled={saving || !changed}
        className="h-11 rounded-full border border-line px-4 text-sm text-ink hover:bg-surface-2 disabled:opacity-60"
      >
        {saving ? "Đang lưu..." : "Lưu hạn mức"}
      </button>
      <p className="basis-full text-xs text-ink-muted">
        0 = không giới hạn. Hạ hạn mức thấp hơn số đang dùng thì người cũ vẫn giữ, chỉ chặn người mới.
      </p>
    </form>
  );
}

function Members({
  orgId,
  studentsPerTeacher,
  onChanged,
  onError,
}: {
  orgId: string;
  studentsPerTeacher: number;
  onChanged: () => void;
  onError: (m: string) => void;
}) {
  const [members, setMembers] = useState<OrgMember[] | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrgRole>("teacher");
  const [saving, setSaving] = useState(false);

  const reload = useCallback(() => {
    listOrgMembers(orgId)
      .then(setMembers)
      .catch(() => setMembers([]));
  }, [orgId]);

  useEffect(reload, [reload]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await addOrgMember(orgId, email.trim(), role);
      setEmail("");
      reload();
      onChanged();
    } catch (err: unknown) {
      onError(err instanceof ApiError ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  async function remove(m: OrgMember) {
    if (!window.confirm(`Xóa ${m.email ?? m.userId} khỏi trung tâm?`)) return;
    try {
      await removeOrgMember(orgId, m.userId);
      reload();
      onChanged();
    } catch (err: unknown) {
      onError(err instanceof ApiError ? err.message : String(err));
    }
  }

  return (
    <div className="mt-5 border-t border-line pt-5">
      <form onSubmit={add} className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">
            Email tài khoản đã đăng ký
          </span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            maxLength={254}
            placeholder="giaovien@truong.edu.vn"
            className="mt-1 w-72 rounded-full border border-line bg-surface px-4 py-2.5 text-sm text-ink"
          />
        </label>
        <label className="block">
          <span className="block text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">Vai trò</span>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as OrgRole)}
            className="mt-1 rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink"
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex h-11 items-center gap-2 rounded-full border border-line px-4 text-sm text-ink hover:bg-surface-2 disabled:opacity-60"
        >
          <UserPlus className="size-4" aria-hidden />
          Thêm
        </button>
      </form>

      {members === null ? (
        <div className="mt-4 h-16 animate-pulse rounded-xl bg-surface-2" />
      ) : members.length === 0 ? (
        <p className="mt-4 text-sm text-ink-muted">Chưa có thành viên nào.</p>
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-xl border border-line">
          {members.map((m) => (
            <li key={m.userId} className="flex items-center justify-between gap-4 px-4 py-2.5">
              <div>
                <p className="text-sm text-ink">{m.email ?? `Tài khoản ${m.userId}`}</p>
                <p className="text-xs text-ink-muted">
                  {ROLE_LABEL[m.role]}
                  {m.studentCount != null && (m.role === "teacher" || m.studentCount > 0) && (
                    <> · {quotaText(m.studentCount, studentsPerTeacher)} học sinh</>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => remove(m)}
                className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs text-ink-muted hover:bg-surface-2"
              >
                <UserMinus className="size-3.5" aria-hidden />
                Xóa
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
