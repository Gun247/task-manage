import { isOwnTask } from "@/lib/roles";
import type { Task, TaskLink } from "@/lib/types";

/** Statuses as named in default-statuses.ts (matched case-insensitively). */
const S = {
  backlog: "backlog",
  inProgress: "in progress",
  hold: "hold",
  modify: "modify",
  uat: "uat",
  prd: "prd",
  done: "done",
} as const;

export function statusKey(task: Pick<Task, "status">) {
  return (task.status?.name ?? "").trim().toLowerCase();
}

/** The date the work is due: UAT date first, then end date. */
export function missionDueDate(task: Task): string | null {
  return task.uatDate ?? task.endDate ?? null;
}

function dayDiffFromToday(iso: string) {
  const due = new Date(iso);
  const today = new Date();
  due.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  return Math.round((due.getTime() - today.getTime()) / 86_400_000);
}

/** "เลยกำหนด 2 วัน" / "ครบวันนี้" / "ครบพรุ่งนี้" / "ครบ 12/12/69" */
export function dueLabel(task: Task): { text: string; tone: "danger" | "warn" | "muted" } | null {
  const due = missionDueDate(task);
  if (!due) return null;
  const diff = dayDiffFromToday(due);
  if (diff < 0) return { text: `เลยกำหนด ${-diff} วัน`, tone: "danger" };
  if (diff === 0) return { text: "ครบกำหนดวันนี้", tone: "warn" };
  if (diff === 1) return { text: "ครบกำหนดพรุ่งนี้", tone: "warn" };
  const label = new Date(due).toLocaleDateString("th-TH", {
    day: "numeric",
    month: "short",
    year: "2-digit",
  });
  return { text: `ครบ ${label}`, tone: "muted" };
}

/** Why this task sits where it does in the queue, in plain words. */
export function queueReason(task: Task): string {
  const key = statusKey(task);
  if (key === S.modify) return "ถูกตีกลับจาก UAT";
  if (key === S.inProgress) return "กำลังทำอยู่";
  const due = dueLabel(task);
  if (due && due.tone !== "muted") return due.text;
  return `Priority ${task.priority?.label ?? "-"}`;
}

function rank(task: Task) {
  const key = statusKey(task);
  // Sent back from UAT first, then what is already started, then the backlog.
  const statusRank = key === S.modify ? 0 : key === S.inProgress ? 1 : 2;
  const due = missionDueDate(task);
  const dueRank = due ? new Date(due).getTime() : Number.MAX_SAFE_INTEGER;
  return [statusRank, dueRank, task.priority?.sortOrder ?? 99, new Date(task.createdAt).getTime()];
}

function compare(a: Task, b: Task) {
  const ra = rank(a);
  const rb = rank(b);
  for (let i = 0; i < ra.length; i += 1) {
    if (ra[i] !== rb[i]) return ra[i] - rb[i];
  }
  return 0;
}

const FINISHED = new Set<string>([S.prd, S.done]);

/** Open tasks this one waits on ("ถูกบล็อกโดย" a task that is not PRD / Done yet). */
export function openBlockers(links: TaskLink[] | undefined) {
  return (links ?? []).filter(
    (link) =>
      link.linkType === "blocks" &&
      link.direction === "in" &&
      !FINISHED.has(link.otherTask.statusName.trim().toLowerCase()),
  );
}

export type MissionBoard = {
  /** Work to do, best next first; blocked tasks go last. */
  queue: Task[];
  blocked: Set<string>;
  waitingUat: Task[];
  onHold: Task[];
  finishedCount: number;
  ownCount: number;
};

export function buildMissionBoard(
  tasks: Task[],
  memberId: string,
  linksByTask: Record<string, TaskLink[]>,
): MissionBoard {
  const own = tasks.filter((task) => isOwnTask(task, memberId));
  const blocked = new Set(
    own
      .filter((task) => openBlockers(linksByTask[task.id]).length > 0)
      .map((task) => task.id),
  );
  const open = own.filter((task) =>
    [S.backlog, S.inProgress, S.modify].includes(statusKey(task) as never),
  );
  const ready = open.filter((task) => !blocked.has(task.id)).sort(compare);
  const waiting = open.filter((task) => blocked.has(task.id)).sort(compare);

  return {
    queue: [...ready, ...waiting],
    blocked,
    waitingUat: own.filter((task) => statusKey(task) === S.uat),
    onHold: own.filter((task) => statusKey(task) === S.hold),
    finishedCount: own.filter((task) => FINISHED.has(statusKey(task))).length,
    ownCount: own.length,
  };
}

export const MISSION_STATUS = S;
