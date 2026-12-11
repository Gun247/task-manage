import {
  DONE_STATUS_NAME,
  PRD_STATUS_NAME,
} from "@/lib/default-statuses";
import { parseMemberRole } from "@/lib/roles";

/**
 * Only the fields the checks read. The Excel and Sheets backends return
 * looser types than Prisma, so the checks do not ask for the full Task.
 */
type HealthMemberRef = { id: string; nickname: string };

export type HealthMember = HealthMemberRef & {
  name?: string;
  employeeId?: string;
  role?: string;
  isActive?: boolean;
};

export type HealthTask = {
  id: string;
  name: string;
  projectId: string;
  project?: { name: string } | null;
  status?: { name: string } | null;
  assignees?: HealthMemberRef[];
  owner?: HealthMemberRef | null;
  startDate: string | null;
  endDate: string | null;
  uatDate: string | null;
  prdDate: string | null;
};

export type HealthSeverity = "critical" | "warning";

export type HealthItem = {
  /** HealthTask id or team member id */
  id: string;
  label: string;
  detail: string;
  /** Where an admin goes to fix it */
  href: string;
};

export type HealthCheck = {
  id: string;
  severity: HealthSeverity;
  title: string;
  /** Why it matters, shown under the title */
  impact: string;
  /** What to do, shown above the item list */
  fix: string;
  items: HealthItem[];
};

export type HealthReport = {
  checkedAt: string;
  taskCount: number;
  memberCount: number;
  checks: HealthCheck[];
};

/** HealthTasks in these statuses are finished; ownership checks skip them. */
const CLOSED_STATUSES = new Set<string>([PRD_STATUS_NAME, DONE_STATUS_NAME]);

function isClosed(task: HealthTask) {
  return CLOSED_STATUSES.has(task.status?.name ?? "");
}

function time(value: string | null) {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : t;
}

function formatDate(value: string | null) {
  const t = time(value);
  if (t === null) return "—";
  return new Date(t).toLocaleDateString("th-TH", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
}

function taskItem(task: HealthTask, detail: string): HealthItem {
  return {
    id: task.id,
    label: task.name,
    detail: [task.project?.name, task.status?.name, detail]
      .filter(Boolean)
      .join(" · "),
    href: `/tasks?project=${encodeURIComponent(task.projectId)}&task=${encodeURIComponent(task.id)}`,
  };
}

function memberItem(member: HealthMember, detail: string): HealthItem {
  return {
    id: member.id,
    label: member.nickname || member.name || member.id,
    detail,
    href: "/permissions",
  };
}

function taskMembers(task: HealthTask) {
  const all = [...(task.assignees ?? [])];
  if (task.owner) all.push(task.owner);
  return all;
}

/**
 * Pure checks over data every backend (SQLite, Excel, Sheets) can list,
 * so the report works whichever DATABASE_MODE is active.
 */
export function buildHealthReport(
  tasks: HealthTask[],
  members: HealthMember[],
  now = new Date(),
): HealthReport {
  const memberById = new Map(members.map((m) => [m.id, m]));
  const openHealthTasks = tasks.filter((task) => !isClosed(task));

  const activeAdmins = members.filter(
    (m) => m.isActive !== false && parseMemberRole(m.role) === "administrator",
  );

  const byEmployeeId = new Map<string, HealthMember[]>();
  for (const member of members) {
    const key = (member.employeeId ?? "").trim().toLowerCase();
    if (!key) continue;
    byEmployeeId.set(key, [...(byEmployeeId.get(key) ?? []), member]);
  }
  const duplicateIdMembers = [...byEmployeeId.values()]
    .filter((group) => group.length > 1)
    .flat();

  const inactiveHolders = openHealthTasks.flatMap((task) => {
    const inactive = taskMembers(task).filter(
      (m) => memberById.get(m.id)?.isActive === false,
    );
    if (inactive.length === 0) return [];
    const names = [...new Set(inactive.map((m) => m.nickname))].join(", ");
    return [taskItem(task, `ถืออยู่โดย ${names} (ปิดใช้งานแล้ว)`)];
  });

  const checks: HealthCheck[] = [
    {
      id: "no-active-admin",
      severity: "critical",
      title: "ไม่มี Administrator ที่ใช้งานอยู่",
      impact: "ไม่มีใครเพิ่มสมาชิก แก้สิทธิ์ หรือตั้งค่าระบบได้",
      fix: "ตั้ง Role ของสมาชิกที่ใช้งานอยู่อย่างน้อย 1 คนเป็น Administrator",
      items:
        activeAdmins.length === 0
          ? [
              {
                id: "admins",
                label: "ไม่มี Administrator",
                detail: `สมาชิกทั้งหมด ${members.length} คน`,
                href: "/permissions",
              },
            ]
          : [],
    },
    {
      id: "duplicate-employee-id",
      severity: "critical",
      title: "รหัสพนักงานซ้ำกัน",
      impact: "คนที่ใช้รหัสนี้อาจเข้าสู่ระบบเป็นบัญชีของคนอื่น",
      fix: "แก้รหัสพนักงานให้ไม่ซ้ำในหน้าจัดการสิทธิ์",
      items: duplicateIdMembers.map((m) =>
        memberItem(m, `รหัส ${m.employeeId}`),
      ),
    },
    {
      id: "member-missing-employee-id",
      severity: "warning",
      title: "สมาชิกที่ใช้งานอยู่ยังไม่มีรหัสพนักงาน",
      impact: "เข้าสู่ระบบไม่ได้จนกว่าจะเพิ่มรหัส",
      fix: "เพิ่มรหัสพนักงานในหน้าจัดการสิทธิ์",
      items: members
        .filter((m) => m.isActive !== false && !(m.employeeId ?? "").trim())
        .map((m) => memberItem(m, "ไม่มีรหัสพนักงาน")),
    },
    {
      id: "task-held-by-inactive",
      severity: "warning",
      title: "งานที่ยังไม่จบ ค้างอยู่กับสมาชิกที่ปิดใช้งาน",
      impact: "ไม่มีใครเห็นงานนี้ในรายการของตัวเอง งานจะค้าง",
      fix: "เปิด task แล้วเปลี่ยนผู้รับผิดชอบหรือเจ้าของงาน",
      items: inactiveHolders,
    },
    {
      id: "task-unassigned",
      severity: "warning",
      title: "งานที่ยังไม่จบ ไม่มีผู้รับผิดชอบ",
      impact: "งานที่ไม่มีคนถืออาจหลุดจากการติดตาม",
      fix: "เปิด task แล้วเลือกผู้รับผิดชอบ",
      items: openHealthTasks
        .filter((task) => (task.assignees ?? []).length === 0)
        .map((task) => taskItem(task, "ไม่มีผู้รับผิดชอบ")),
    },
    {
      id: "closed-without-prd-date",
      severity: "warning",
      title: "งาน PRD / Done ที่ไม่มีวัน PRD",
      impact: "สรุป Timeline จะนับงานนี้ไม่ครบ",
      fix: "เปิด task แล้วใส่วัน PRD",
      items: tasks
        .filter((task) => isClosed(task) && !time(task.prdDate))
        .map((task) => taskItem(task, "ไม่มีวัน PRD")),
    },
    {
      id: "end-before-start",
      severity: "warning",
      title: "วันสิ้นสุดอยู่ก่อนวันเริ่ม",
      impact: "งานจะแสดงผิดในปฏิทินและ Timeline",
      fix: "เปิด task แล้วแก้วันเริ่มหรือวันสิ้นสุด",
      items: tasks
        .filter((task) => {
          const start = time(task.startDate);
          const end = time(task.endDate);
          return start !== null && end !== null && end < start;
        })
        .map((task) =>
          taskItem(
            task,
            `เริ่ม ${formatDate(task.startDate)} · สิ้นสุด ${formatDate(task.endDate)}`,
          ),
        ),
    },
    {
      id: "prd-before-uat",
      severity: "warning",
      title: "วัน PRD อยู่ก่อนวัน UAT",
      impact: "ลำดับการขึ้นระบบผิด รายงาน UAT/PRD จะเพี้ยน",
      fix: "เปิด task แล้วแก้วัน UAT หรือวัน PRD",
      items: tasks
        .filter((task) => {
          const uat = time(task.uatDate);
          const prd = time(task.prdDate);
          return uat !== null && prd !== null && prd < uat;
        })
        .map((task) =>
          taskItem(
            task,
            `UAT ${formatDate(task.uatDate)} · PRD ${formatDate(task.prdDate)}`,
          ),
        ),
    },
  ];

  return {
    checkedAt: now.toISOString(),
    taskCount: tasks.length,
    memberCount: members.length,
    checks,
  };
}
