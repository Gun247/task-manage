/** Jira team-managed inspired roles for FWF Task Manager. */
export type MemberRole = "viewer" | "member" | "administrator";

export const MEMBER_ROLES: MemberRole[] = [
  "viewer",
  "member",
  "administrator",
];

export const ROLE_LABELS: Record<MemberRole, string> = {
  viewer: "Viewer",
  member: "Member",
  administrator: "Administrator",
};

export const ROLE_DESCRIPTIONS: Record<MemberRole, string> = {
  viewer:
    "ดูงาน คอมเมนต์ Watch และย้ายงานของตัวเองเป็น In Progress / UAT ได้ แต่สร้าง/แก้ task ไม่ได้",
  member: "สร้าง แก้ เปลี่ยนสถานะ และลิงก์ task ได้",
  administrator: "สิทธิ Member ทั้งหมด + Settings / WIP / จัดการโปรเจกต์ / ลบ task",
};

export function parseMemberRole(value: unknown): MemberRole {
  if (value === "viewer" || value === "member" || value === "administrator") {
    return value;
  }
  return "member";
}

export function canBrowseTasks(_role: MemberRole) {
  return true;
}

export function canComment(role: MemberRole) {
  return Boolean(role);
}

export function canWatch(role: MemberRole) {
  return Boolean(role);
}

export function canCreateOrEditTasks(role: MemberRole) {
  return role === "member" || role === "administrator";
}

export function canTransitionTasks(role: MemberRole) {
  return role === "member" || role === "administrator";
}

/** Statuses a Viewer may move their own task into. */
export const VIEWER_TARGET_STATUS_NAMES = ["In Progress", "UAT"];

export function isViewerTargetStatus(statusName: string | null | undefined) {
  const needle = (statusName ?? "").trim().toLowerCase();
  return VIEWER_TARGET_STATUS_NAMES.some(
    (name) => name.toLowerCase() === needle,
  );
}

/** A task counts as the member's own when they are an assignee or the owner. */
export function isOwnTask(
  task: {
    ownerId?: string | null;
    assigneeId?: string | null;
    assignees?: { id: string }[];
  },
  memberId: string | null | undefined,
) {
  if (!memberId) return false;
  return (
    task.ownerId === memberId ||
    task.assigneeId === memberId ||
    (task.assignees ?? []).some((member) => member.id === memberId)
  );
}

/**
 * Why this member may not move the task to that status, or null if allowed.
 * Members and admins may move anything; Viewers only their own task, only
 * into In Progress or UAT.
 */
export function statusChangeDeniedReason(
  role: MemberRole,
  input: { ownTask: boolean; nextStatusName: string },
): string | null {
  if (canTransitionTasks(role)) return null;
  if (!input.ownTask) {
    return "Viewer เปลี่ยนสถานะได้เฉพาะงานที่ตัวเองรับผิดชอบ";
  }
  if (!isViewerTargetStatus(input.nextStatusName)) {
    return `Viewer ย้ายงานได้เฉพาะ ${VIEWER_TARGET_STATUS_NAMES.join(" หรือ ")}`;
  }
  return null;
}

export function canDeleteTasks(role: MemberRole) {
  return role === "administrator";
}

export function canManageSettings(role: MemberRole) {
  return role === "administrator";
}

export function canManageProjects(role: MemberRole) {
  return role === "administrator";
}

export const ROLE_PERMISSION_MATRIX: {
  label: string;
  viewer: boolean;
  member: boolean;
  administrator: boolean;
}[] = [
  { label: "ดู task / โปรเจกต์", viewer: true, member: true, administrator: true },
  { label: "Comment / Watch", viewer: true, member: true, administrator: true },
  { label: "สร้าง / แก้ task", viewer: false, member: true, administrator: true },
  {
    label: "ย้ายงานของตัวเองเป็น In Progress / UAT",
    viewer: true,
    member: true,
    administrator: true,
  },
  { label: "เปลี่ยนสถานะทุกแบบ (Kanban)", viewer: false, member: true, administrator: true },
  { label: "ลิงก์ task", viewer: false, member: true, administrator: true },
  { label: "ลบ task", viewer: false, member: false, administrator: true },
  { label: "Settings / WIP / ธีม", viewer: false, member: false, administrator: true },
  { label: "จัดการโปรเจกต์", viewer: false, member: false, administrator: true },
];
