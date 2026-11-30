/**
 * Trường, lớp học và bài giao. Bám theo `server/app/routers/orgs.py` và `server/app/routers/classes.py`.
 */
import { apiFetch } from "./client";

export type OrgRole = "owner" | "teacher" | "student";
export type Difficulty = "easy" | "normal" | "hard";
export type HandFilter = "both" | "left" | "right";

export interface Org {
  id: string;
  name: string;
  contactEmail: string | null;
  planCode: string;
  seatLimit: number;
  /** Gói B2B: số giáo viên tối đa (0 = không giới hạn). */
  teacherLimit: number;
  /** Gói B2B: số học sinh tối đa của mỗi giáo viên, cộng mọi lớp đang mở (0 = không giới hạn). */
  studentsPerTeacher: number;
  /** Lượt tải bài mỗi tháng dùng chung cho các giáo viên (khách 2026-11-19: 50; 0 = không giới hạn). */
  uploadQuotaMonthly?: number;
  /** Số suất giáo viên đang dùng (giáo viên + quản trị trường đang có lớp). */
  teacherCount: number | null;
  termStart: string;
  termEnd: string;
  note: string | null;
  memberCount: number | null;
  myRole: OrgRole | null;
  active: boolean;
  createdAt: string;
}

export interface OrgMember {
  userId: number;
  email: string | null;
  role: OrgRole;
  /** Số học sinh đang dạy (chỉ có với giáo viên / quản trị trường). */
  studentCount?: number | null;
  createdAt: string;
}

export interface ClassRoom {
  id: string;
  orgId: string;
  orgName: string | null;
  name: string;
  description: string | null;
  teacherId: number;
  teacherEmail: string | null;
  archived: boolean;
  studentCount: number | null;
  assignmentCount: number | null;
  createdAt: string;
  /** Chỉ giáo viên nhận được mã lớp. */
  joinCode?: string;
  /** Chỉ giáo viên: số học sinh khác nhau của giáo viên phụ trách trên mọi lớp đang mở trong trường. */
  teacherStudentCount?: number | null;
  /** Chỉ giáo viên: hạn mức học sinh mỗi giáo viên của trường (0 = không giới hạn). */
  studentsPerTeacher?: number | null;
}

export interface AssignmentResult {
  assignmentId: string;
  userId: number;
  studentEmail: string | null;
  attempts: number;
  bestOverall: number;
  bestSessionId: string | null;
  passed: boolean;
  passedAt: string | null;
  firstAttemptAt: string | null;
  lastAttemptAt: string | null;
  teacherComment: string | null;
  teacherReviewedAt: string | null;
}

export interface Assignment {
  id: string;
  classId: string;
  songId: string;
  songTitle: string | null;
  title: string;
  instructions: string | null;
  difficulty: Difficulty;
  hand: HandFilter;
  targetScore: number;
  minTempo: number;
  dueAt: string | null;
  archived: boolean;
  createdAt: string;
  myResult?: AssignmentResult;
  /** Chỉ có ở GET /classes/assignments/mine. */
  className?: string | null;
}

export interface ClassStudent {
  userId: number;
  email: string | null;
  joinedAt: string;
}

export interface AssignmentInput {
  songId: string;
  title: string;
  instructions?: string | null;
  difficulty: Difficulty;
  hand: HandFilter;
  targetScore: number;
  minTempo: number;
  dueAt?: string | null;
}

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: "Dễ",
  normal: "Vừa",
  hard: "Khó",
};

export const HAND_LABEL: Record<HandFilter, string> = {
  both: "Hai tay",
  left: "Tay trái",
  right: "Tay phải",
};

export const ROLE_LABEL: Record<OrgRole, string> = {
  owner: "Quản trị trung tâm",
  teacher: "Giáo viên",
  student: "Học sinh",
};

// --- Trường ---------------------------------------------------------------

export const listOrgs = () => apiFetch<Org[]>("/orgs");
export const getOrg = (id: string) => apiFetch<Org>(`/orgs/${encodeURIComponent(id)}`);
export const listOrgMembers = (id: string) => apiFetch<OrgMember[]>(`/orgs/${encodeURIComponent(id)}/members`);

export const createOrg = (body: {
  name: string;
  contactEmail?: string | null;
  seatLimit: number;
  teacherLimit: number;
  studentsPerTeacher: number;
  uploadQuotaMonthly: number;
  termStart: string;
  termEnd: string;
  note?: string | null;
}) => apiFetch<Org>("/orgs", { method: "POST", body: JSON.stringify(body) });

export const updateOrgLimits = (
  orgId: string,
  body: { teacherLimit?: number; studentsPerTeacher?: number; uploadQuotaMonthly?: number },
) =>
  apiFetch<Org>(`/orgs/${encodeURIComponent(orgId)}`, { method: "PUT", body: JSON.stringify(body) });

/** "18/20" hoặc "18 (không giới hạn)" khi hạn mức là 0. */
export function quotaText(used: number | null | undefined, limit: number | null | undefined): string {
  const n = used ?? 0;
  return limit ? `${n}/${limit}` : `${n} (không giới hạn)`;
}

export const isQuotaFull = (used: number | null | undefined, limit: number | null | undefined) =>
  !!limit && (used ?? 0) >= limit;

export const addOrgMember = (orgId: string, email: string, role: OrgRole) =>
  apiFetch<{ userId: number; email: string; role: OrgRole }>(`/orgs/${encodeURIComponent(orgId)}/members`, {
    method: "POST",
    body: JSON.stringify({ email, role }),
  });

export const removeOrgMember = (orgId: string, userId: number) =>
  apiFetch<void>(`/orgs/${encodeURIComponent(orgId)}/members/${userId}`, { method: "DELETE" });

// --- Lớp ------------------------------------------------------------------

export const listClasses = () => apiFetch<{ teaching: ClassRoom[]; studying: ClassRoom[] }>("/classes");
export const getClass = (id: string) => apiFetch<ClassRoom>(`/classes/${encodeURIComponent(id)}`);

export const createClass = (orgId: string, name: string, description?: string) =>
  apiFetch<ClassRoom>("/classes", { method: "POST", body: JSON.stringify({ orgId, name, description }) });

export const updateClass = (id: string, body: { name?: string; description?: string; archived?: boolean }) =>
  apiFetch<ClassRoom>(`/classes/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(body) });

export const joinClass = (joinCode: string) =>
  apiFetch<ClassRoom>("/classes/join", { method: "POST", body: JSON.stringify({ joinCode }) });

export const listStudents = (classId: string) =>
  apiFetch<ClassStudent[]>(`/classes/${encodeURIComponent(classId)}/students`);

export const removeStudent = (classId: string, userId: number) =>
  apiFetch<void>(`/classes/${encodeURIComponent(classId)}/students/${userId}`, { method: "DELETE" });

// --- Bài giao -------------------------------------------------------------

export const listAssignments = (classId: string) =>
  apiFetch<Assignment[]>(`/classes/${encodeURIComponent(classId)}/assignments`);

export const myAssignments = () => apiFetch<Assignment[]>("/classes/assignments/mine");

export const createAssignment = (classId: string, body: AssignmentInput) =>
  apiFetch<Assignment>(`/classes/${encodeURIComponent(classId)}/assignments`, {
    method: "POST",
    body: JSON.stringify(body),
  });

export const updateAssignment = (classId: string, id: string, body: Partial<AssignmentInput> & { archived?: boolean }) =>
  apiFetch<Assignment>(`/classes/${encodeURIComponent(classId)}/assignments/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });

export const archiveAssignment = (classId: string, id: string) =>
  apiFetch<void>(`/classes/${encodeURIComponent(classId)}/assignments/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });

export const listResults = (classId: string, assignmentId: string) =>
  apiFetch<AssignmentResult[]>(
    `/classes/${encodeURIComponent(classId)}/assignments/${encodeURIComponent(assignmentId)}/results`,
  );

export const commentResult = (classId: string, assignmentId: string, userId: number, comment: string) =>
  apiFetch<AssignmentResult>(
    `/classes/${encodeURIComponent(classId)}/assignments/${encodeURIComponent(assignmentId)}/results/${userId}`,
    { method: "PUT", body: JSON.stringify({ comment }) },
  );

/** Đường dẫn mở trang học bài đúng yêu cầu của bài giao. */
export function practiceHref(a: Assignment): string {
  const params = new URLSearchParams({
    difficulty: a.difficulty,
    tempo: String(a.minTempo),
    mode: "play",
  });
  return `/learn/${encodeURIComponent(a.songId)}?${params.toString()}`;
}
