import { promotePrdTasksToDoneIfDue } from "@/lib/promote-prd-throttle";
import { createId, ExcelTable } from "./excel/table";
import {
  DEFAULT_STATUSES,
  DONE_STATUS_NAME,
  getReservedStatusNameError,
  getStatusUpdateError,
  isDefaultStatusName,
  PRD_STATUS_NAME,
  shouldAutoPromotePrdToDone,
} from "./default-statuses";
import {
  assertPostReleaseReason,
  assertStatusTransitionGates,
  buildPostReleaseChangeDrafts,
  detectReachedMilestones,
} from "./post-release-change";
import {
  DEFAULT_TASK_TYPES,
  normalizeTaskTypes,
  parseTaskTypes,
  rewriteTaskTypeList,
  serializeTaskTypes,
} from "./task-types";

export type ExcelProject = {
  id: string;
  name: string;
  description: string;
  color: string;
  theme: string;
  wipLimitsJson?: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type ExcelPriority = {
  id: string;
  label: string;
  color: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type ExcelStatus = {
  id: string;
  name: string;
  color: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type ExcelTeamMember = {
  id: string;
  name: string;
  nickname: string;
  email: string;
  employeeId: string;
  role?: string;
  color: string;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type ExcelTaskTypeOption = {
  id: string;
  name: string;
  color: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type ExcelTask = {
  id: string;
  name: string;
  description: string;
  remarks: string;
  source: string;
  taskType: string;
  startDate: string;
  endDate: string;
  uatDate: string;
  prdDate: string;
  sortOrder: number;
  projectId: string;
  priorityId: string;
  statusId: string;
  assigneeId: string | null;
  ownerId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ExcelStatusHistory = {
  id: string;
  taskId: string;
  fromStatusId: string;
  fromStatusName: string;
  toStatusId: string;
  toStatusName: string;
  changedAt: string;
  createdAt: string;
  updatedAt: string;
};

export type ExcelPostReleaseChange = {
  id: string;
  taskId: string;
  changeType: string;
  fromValue: string;
  toValue: string;
  reason: string;
  afterMilestone: string;
  changedAt: string;
  createdAt: string;
  updatedAt: string;
};

export type ExcelSubtask = {
  id: string;
  taskId: string;
  name: string;
  isDone: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type ExcelSubtaskAssignee = {
  id: string;
  subtaskId: string;
  teamMemberId: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type ExcelTaskAssignee = {
  id: string;
  taskId: string;
  teamMemberId: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

const projectsTable = new ExcelTable<ExcelProject>("Projects", [
  "id",
  "name",
  "description",
  "color",
  "theme",
  "wipLimitsJson",
  "sortOrder",
  "createdAt",
  "updatedAt",
]);

const prioritiesTable = new ExcelTable<ExcelPriority>("Priorities", [
  "id",
  "label",
  "color",
  "sortOrder",
  "createdAt",
  "updatedAt",
]);

const statusesTable = new ExcelTable<ExcelStatus>("Statuses", [
  "id",
  "name",
  "color",
  "sortOrder",
  "createdAt",
  "updatedAt",
]);

const teamMembersTable = new ExcelTable<ExcelTeamMember>("TeamMembers", [
  "id",
  "name",
  "nickname",
  "email",
  "employeeId",
  "role",
  "color",
  "isActive",
  "sortOrder",
  "createdAt",
  "updatedAt",
]);

const taskTypesTable = new ExcelTable<ExcelTaskTypeOption>("TaskTypes", [
  "id",
  "name",
  "color",
  "sortOrder",
  "createdAt",
  "updatedAt",
]);

const tasksTable = new ExcelTable<ExcelTask>("Tasks", [
  "id",
  "name",
  "description",
  "remarks",
  "source",
  "taskType",
  "startDate",
  "endDate",
  "uatDate",
  "prdDate",
  "sortOrder",
  "projectId",
  "priorityId",
  "statusId",
  "assigneeId",
  "ownerId",
  "createdAt",
  "updatedAt",
]);

const statusHistoriesTable = new ExcelTable<ExcelStatusHistory>("StatusHistories", [
  "id",
  "taskId",
  "fromStatusId",
  "fromStatusName",
  "toStatusId",
  "toStatusName",
  "changedAt",
  "createdAt",
  "updatedAt",
]);

const postReleaseChangesTable = new ExcelTable<ExcelPostReleaseChange>(
  "PostReleaseChanges",
  [
    "id",
    "taskId",
    "changeType",
    "fromValue",
    "toValue",
    "reason",
    "afterMilestone",
    "changedAt",
    "createdAt",
    "updatedAt",
  ],
);

const subtasksTable = new ExcelTable<ExcelSubtask>("Subtasks", [
  "id",
  "taskId",
  "name",
  "isDone",
  "sortOrder",
  "createdAt",
  "updatedAt",
]);

const taskAssigneesTable = new ExcelTable<ExcelTaskAssignee>("TaskAssignees", [
  "id",
  "taskId",
  "teamMemberId",
  "sortOrder",
  "createdAt",
  "updatedAt",
]);

const subtaskAssigneesTable = new ExcelTable<ExcelSubtaskAssignee>("SubtaskAssignees", [
  "id",
  "subtaskId",
  "teamMemberId",
  "sortOrder",
  "createdAt",
  "updatedAt",
]);

function serializeStatusHistory(entry: ExcelStatusHistory) {
  return {
    id: entry.id,
    taskId: entry.taskId,
    fromStatusId: entry.fromStatusId || null,
    fromStatusName: entry.fromStatusName,
    toStatusId: entry.toStatusId,
    toStatusName: entry.toStatusName,
    changedAt: entry.changedAt,
  };
}

function serializePostReleaseChange(entry: ExcelPostReleaseChange) {
  return {
    id: entry.id,
    taskId: entry.taskId,
    changeType: entry.changeType,
    fromValue: entry.fromValue,
    toValue: entry.toValue,
    reason: entry.reason,
    afterMilestone: entry.afterMilestone,
    changedAt: entry.changedAt,
  };
}

function postReleaseChangesForTask(
  changes: ExcelPostReleaseChange[],
  taskId: string,
) {
  return changes
    .filter((entry) => entry.taskId === taskId)
    .sort((a, b) => a.changedAt.localeCompare(b.changedAt))
    .map(serializePostReleaseChange);
}

function serializeSubtask(
  entry: ExcelSubtask,
  assignees: Array<{
    id: string;
    name: string;
    nickname: string;
    email: string;
    employeeId: string;
    color: string;
    isActive: boolean;
    sortOrder: number;
  }> = [],
) {
  return {
    id: entry.id,
    taskId: entry.taskId,
    name: entry.name,
    isDone: Boolean(entry.isDone),
    sortOrder: Number(entry.sortOrder) || 0,
    assignees,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
  };
}

function historyForTask(histories: ExcelStatusHistory[], taskId: string) {
  return histories
    .filter((entry) => entry.taskId === taskId)
    .sort((a, b) => a.changedAt.localeCompare(b.changedAt))
    .map(serializeStatusHistory);
}

function subtasksForTask(
  subtasks: ExcelSubtask[],
  taskId: string,
  subtaskAssignments: ExcelSubtaskAssignee[] = [],
  members: ExcelTeamMember[] = [],
) {
  const memberById = new Map(members.map((member) => [member.id, member]));
  return subtasks
    .filter((entry) => entry.taskId === taskId)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt))
    .map((entry) => {
      const assignees = subtaskAssignments
        .filter((assignment) => assignment.subtaskId === entry.id)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt))
        .map((assignment) => memberById.get(assignment.teamMemberId))
        .filter(Boolean)
        .map((member) => ({
          id: member!.id,
          name: member!.name ?? "",
          nickname: member!.nickname,
          email: member!.email ?? "",
          employeeId: member!.employeeId ?? "",
          role: (member!.role as "viewer" | "member" | "administrator") || "member",
          color: member!.color,
          isActive: Boolean(member!.isActive),
          sortOrder: Number(member!.sortOrder) || 0,
        }));
      return serializeSubtask(entry, assignees);
    });
}

function normalizeAssigneeIds(input?: {
  assigneeIds?: string[] | null;
  assigneeId?: string | null;
}) {
  if (!input) return null;
  if (input.assigneeIds !== undefined) {
    return [...new Set((input.assigneeIds ?? []).filter(Boolean))];
  }
  if (input.assigneeId !== undefined) {
    return input.assigneeId ? [input.assigneeId] : [];
  }
  return null;
}

async function syncTaskAssignees(taskId: string, assigneeIds: string[]) {
  await taskAssigneesTable.deleteWhere((entry) => entry.taskId === taskId);
  for (const [index, teamMemberId] of assigneeIds.entries()) {
    await taskAssigneesTable.create({
      id: createId(),
      taskId,
      teamMemberId,
      sortOrder: index,
    });
  }
  await tasksTable.update(taskId, {
    assigneeId: assigneeIds[0] ?? null,
  });

  const allowed = new Set(assigneeIds);
  const taskSubtasks = (await subtasksTable.getAll()).filter(
    (entry) => entry.taskId === taskId,
  );
  const subtaskIds = new Set(taskSubtasks.map((entry) => entry.id));
  await subtaskAssigneesTable.deleteWhere(
    (entry) =>
      subtaskIds.has(entry.subtaskId) && !allowed.has(entry.teamMemberId),
  );
}

async function syncSubtaskAssignees(
  subtaskId: string,
  assigneeIds: string[],
  allowedAssigneeIds: string[],
) {
  const allowed = new Set(allowedAssigneeIds);
  const filtered = [...new Set(assigneeIds.filter((id) => allowed.has(id)))];
  await subtaskAssigneesTable.deleteWhere((entry) => entry.subtaskId === subtaskId);
  for (const [index, teamMemberId] of filtered.entries()) {
    await subtaskAssigneesTable.create({
      id: createId(),
      subtaskId,
      teamMemberId,
      sortOrder: index,
    });
  }
  return filtered;
}

async function getTaskAssigneeIds(taskId: string) {
  const [task, assignments] = await Promise.all([
    tasksTable.findById(taskId),
    taskAssigneesTable.getAll(),
  ]);
  if (!task) return [];
  const linked = assignments
    .filter((entry) => entry.taskId === taskId)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((entry) => entry.teamMemberId);
  if (linked.length > 0) return linked;
  return task.assigneeId ? [task.assigneeId] : [];
}

async function loadSubtaskWithAssignees(subtask: ExcelSubtask) {
  const [assignments, members] = await Promise.all([
    subtaskAssigneesTable.getAll(),
    teamMembersTable.getAll(),
  ]);
  const [hydrated] = subtasksForTask(
    [subtask],
    subtask.taskId,
    assignments,
    members,
  );
  return hydrated;
}

function assigneesForTask(
  assignments: ExcelTaskAssignee[],
  members: ExcelTeamMember[],
  task: ExcelTask,
) {
  const memberById = new Map(members.map((member) => [member.id, member]));
  const linked = assignments
    .filter((entry) => entry.taskId === task.id)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((entry) => memberById.get(entry.teamMemberId))
    .filter((member): member is ExcelTeamMember => Boolean(member));

  if (linked.length > 0) return linked;

  if (task.assigneeId) {
    const legacy = memberById.get(task.assigneeId);
    return legacy ? [legacy] : [];
  }

  return [];
}

async function recordStatusChange(params: {
  taskId: string;
  fromStatusId?: string | null;
  toStatusId: string;
}) {
  const [fromStatus, toStatus] = await Promise.all([
    params.fromStatusId
      ? statusesTable.findById(params.fromStatusId)
      : Promise.resolve(null),
    statusesTable.findById(params.toStatusId),
  ]);

  const changedAt = new Date().toISOString();
  await statusHistoriesTable.create({
    id: createId(),
    taskId: params.taskId,
    fromStatusId: params.fromStatusId ?? "",
    fromStatusName: fromStatus?.name ?? "",
    toStatusId: params.toStatusId,
    toStatusName: toStatus?.name ?? "",
    changedAt,
  });
}

async function hydrateTask(
  task: ExcelTask,
  histories: ExcelStatusHistory[] = [],
  subtasks: ExcelSubtask[] = [],
  assignments: ExcelTaskAssignee[] = [],
  members: ExcelTeamMember[] = [],
  subtaskAssignments: ExcelSubtaskAssignee[] = [],
  postReleaseChanges: ExcelPostReleaseChange[] = [],
) {
  const [project, priority, status] = await Promise.all([
    projectsTable.findById(task.projectId),
    prioritiesTable.findById(task.priorityId),
    statusesTable.findById(task.statusId),
  ]);

  if (!project || !priority || !status) {
    throw new Error(`Task ${task.id} has missing relations`);
  }

  const assignees = assigneesForTask(assignments, members, task);
  const assignee = assignees[0] ?? null;
  const owner =
    members.find((member) => member.id === task.ownerId) ?? null;
  const taskTypes = parseTaskTypes(task.taskType);
  const taskPostReleaseChanges = postReleaseChangesForTask(
    postReleaseChanges,
    task.id,
  );

  let wipLimits: Record<string, number> = {};
  try {
    if (project.wipLimitsJson) {
      wipLimits = JSON.parse(project.wipLimitsJson) as Record<string, number>;
    }
  } catch {
    wipLimits = {};
  }

  return {
    ...task,
    source: task.source || "",
    startDate: task.startDate || null,
    endDate: task.endDate || null,
    uatDate: task.uatDate || null,
    prdDate: task.prdDate || null,
    assigneeId: assignee?.id ?? null,
    ownerId: owner?.id ?? null,
    taskType: taskTypes[0],
    taskTypes,
    project: { ...project, wipLimits },
    priority,
    status,
    assignee,
    assignees,
    owner,
    statusHistory: historyForTask(histories, task.id),
    postReleaseChanges: taskPostReleaseChanges,
    hasPostReleaseChanges: taskPostReleaseChanges.length > 0,
    comments: [],
    links: [],
    watchers: [],
    subtasks: subtasksForTask(subtasks, task.id, subtaskAssignments, members),
  };
}

function withProjectWipLimits(project: ExcelProject) {
  let wipLimits: Record<string, number> = {};
  try {
    if (project.wipLimitsJson) {
      wipLimits = JSON.parse(project.wipLimitsJson) as Record<string, number>;
    }
  } catch {
    wipLimits = {};
  }
  return { ...project, wipLimits };
}

export async function listProjects() {
  const projects = await projectsTable.getAll();
  const tasks = await tasksTable.getAll();
  return projects
    .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt))
    .map((project) => ({
      ...withProjectWipLimits(project),
      _count: { tasks: tasks.filter((task) => task.projectId === project.id).length },
    }));
}

export async function createProject(data: {
  name: string;
  description?: string;
  color?: string;
  theme?: string;
  wipLimits?: Record<string, number>;
}) {
  const sortOrder = (await projectsTable.maxOf("sortOrder")) + 1;
  const project = await projectsTable.create({
    id: createId(),
    name: data.name,
    description: data.description ?? "",
    color: data.color ?? "#6BB82A",
    theme: data.theme ?? "clean",
    wipLimitsJson: JSON.stringify(data.wipLimits ?? {}),
    sortOrder,
  });
  return withProjectWipLimits(project);
}

export async function updateProject(
  id: string,
  data: Partial<
    Pick<ExcelProject, "name" | "description" | "color" | "theme" | "sortOrder">
  > & { wipLimits?: Record<string, number> },
) {
  const { wipLimits, ...rest } = data;
  const project = await projectsTable.update(id, {
    ...rest,
    ...(wipLimits !== undefined
      ? { wipLimitsJson: JSON.stringify(wipLimits) }
      : {}),
  });
  return withProjectWipLimits(project);
}

export async function deleteProject(id: string) {
  const taskCount = await tasksTable.count((task) => task.projectId === id);
  if (taskCount > 0) {
    throw new Error("Cannot delete project with existing tasks");
  }
  await projectsTable.delete(id);
}

export async function listPriorities() {
  const priorities = await prioritiesTable.getAll();
  return priorities.sort((a, b) => a.sortOrder - b.sortOrder);
}

export async function createPriority(data: { label: string; color?: string }) {
  const label = data.label.trim();
  if (!label) {
    throw new Error("กรุณากรอกชื่อ Priority");
  }
  const priorities = await prioritiesTable.getAll();
  if (priorities.some((item) => item.label.toLowerCase() === label.toLowerCase())) {
    throw new Error(`มี Priority "${label}" อยู่แล้ว`);
  }
  const maxOrder = priorities.reduce((max, item) => Math.max(max, item.sortOrder), -1);
  return prioritiesTable.create({
    id: createId(),
    label,
    color: data.color?.trim() || "#64748b",
    sortOrder: maxOrder + 1,
  });
}

export async function updatePriority(
  id: string,
  data: Partial<Pick<ExcelPriority, "label" | "color" | "sortOrder">>,
) {
  return prioritiesTable.update(id, data);
}

export async function deletePriority(id: string) {
  const tasks = await tasksTable.getAll();
  const count = tasks.filter((item) => item.priorityId === id).length;
  if (count > 0) {
    throw new Error(`ไม่สามารถลบ Priority นี้ได้ เพราะมี ${count} task ใช้งานอยู่`);
  }
  const priorities = await prioritiesTable.getAll();
  if (priorities.length <= 1) {
    throw new Error("ต้องมี Priority อย่างน้อย 1 รายการ");
  }
  await prioritiesTable.delete(id);
}

export async function ensureDefaultStatuses() {
  const statuses = await statusesTable.getAll();
  for (const status of DEFAULT_STATUSES) {
    const existing = statuses.find((item) => item.name === status.name);
    if (existing) {
      await statusesTable.update(existing.id, {
        color: status.color,
        sortOrder: status.sortOrder,
      });
    } else {
      await statusesTable.create({
        id: createId(),
        name: status.name,
        color: status.color,
        sortOrder: status.sortOrder,
      });
    }
  }
}

export async function promotePrdTasksToDone() {
  await ensureDefaultStatuses();
  const statuses = await statusesTable.getAll();
  const prdStatus = statuses.find((item) => item.name === PRD_STATUS_NAME);
  const doneStatus = statuses.find((item) => item.name === DONE_STATUS_NAME);
  if (!prdStatus || !doneStatus) return 0;

  const [tasks, histories] = await Promise.all([
    tasksTable.getAll(),
    statusHistoriesTable.getAll(),
  ]);
  const now = new Date();
  let promoted = 0;

  for (const task of tasks) {
    if (task.statusId !== prdStatus.id) continue;

    const enteredPrd = histories
      .filter(
        (entry) =>
          entry.taskId === task.id && entry.toStatusId === prdStatus.id,
      )
      .sort((a, b) => b.changedAt.localeCompare(a.changedAt))[0];

    if (
      !shouldAutoPromotePrdToDone({
        enteredPrdAt: enteredPrd?.changedAt ?? null,
        prdDate: task.prdDate || null,
        updatedAt: task.updatedAt,
        now,
      })
    ) {
      continue;
    }

    await recordStatusChange({
      taskId: task.id,
      fromStatusId: prdStatus.id,
      toStatusId: doneStatus.id,
    });
    await tasksTable.update(task.id, { statusId: doneStatus.id });
    promoted += 1;
  }

  return promoted;
}

export async function listStatuses() {
  await ensureDefaultStatuses();
  const statuses = await statusesTable.getAll();
  return statuses.sort((a, b) => a.sortOrder - b.sortOrder);
}

export async function createStatus(data: { name: string; color?: string }) {
  const reserved = getReservedStatusNameError(data.name);
  if (reserved) throw new Error(reserved);
  const sortOrder = (await statusesTable.maxOf("sortOrder")) + 1;
  return statusesTable.create({
    id: createId(),
    name: data.name,
    color: data.color ?? "#6B7280",
    sortOrder,
  });
}

export async function updateStatus(
  id: string,
  data: Partial<Pick<ExcelStatus, "name" | "color" | "sortOrder">>,
) {
  const existing = await statusesTable.findById(id);
  if (!existing) throw new Error(`Status not found: ${id}`);
  const protectedError = getStatusUpdateError(existing.name, data);
  if (protectedError) throw new Error(protectedError);
  return statusesTable.update(id, data);
}

export async function deleteStatus(id: string, moveToStatusId?: string) {
  const existing = await statusesTable.findById(id);
  if (!existing) throw new Error(`Status not found: ${id}`);
  if (isDefaultStatusName(existing.name)) {
    throw new Error(`ไม่สามารถลบสถานะเริ่มต้น "${existing.name}" ได้`);
  }

  const taskCount = await tasksTable.count((task) => task.statusId === id);
  if (taskCount > 0) {
    if (!moveToStatusId) {
      const error = new Error("Status has tasks. Provide moveToStatusId to reassign them.");
      (error as Error & { taskCount: number }).taskCount = taskCount;
      throw error;
    }
    await tasksTable.updateMany((task) => task.statusId === id, {
      statusId: moveToStatusId,
    });
  }
  await statusesTable.delete(id);
}

export async function listTeamMembers() {
  const members = await teamMembersTable.getAll();
  return members
    .filter((member) => member.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((member) => ({
      ...member,
      role: member.role || "member",
    }));
}

export async function listTimelineTasks(projectId?: string | null) {
  const [tasks, projects, priorities, statuses, assignments, members] =
    await Promise.all([
      tasksTable.getAll(),
      projectsTable.getAll(),
      prioritiesTable.getAll(),
      statusesTable.getAll(),
      taskAssigneesTable.getAll(),
      teamMembersTable.getAll(),
    ]);

  const projectById = new Map(projects.map((item) => [item.id, item]));
  const priorityById = new Map(priorities.map((item) => [item.id, item]));
  const statusById = new Map(statuses.map((item) => [item.id, item]));

  return tasks
    .filter((task) => (projectId ? task.projectId === projectId : true))
    .filter((task) => task.uatDate || task.prdDate)
    .sort(
      (a, b) =>
        a.uatDate.localeCompare(b.uatDate) ||
        a.prdDate.localeCompare(b.prdDate) ||
        a.sortOrder - b.sortOrder,
    )
    .map((task) => {
      const project = projectById.get(task.projectId);
      const priority = priorityById.get(task.priorityId);
      const status = statusById.get(task.statusId);
      if (!project || !priority || !status) {
        throw new Error(`Task ${task.id} has missing relations`);
      }

      const assignees = assigneesForTask(assignments, members, task);
      const assignee = assignees[0] ?? null;
      const owner = members.find((member) => member.id === task.ownerId) ?? null;
      const taskTypes = parseTaskTypes(task.taskType);

      return {
        ...task,
        source: task.source || "",
        startDate: task.startDate || null,
        endDate: task.endDate || null,
        uatDate: task.uatDate || null,
        prdDate: task.prdDate || null,
        assigneeId: assignee?.id ?? null,
        ownerId: owner?.id ?? null,
        taskType: taskTypes[0],
        taskTypes,
        project,
        priority,
        status,
        assignee,
        assignees,
        owner,
        statusHistory: [],
        postReleaseChanges: [],
        hasPostReleaseChanges: false,
        subtasks: [],
      };
    });
}

export async function createTeamMember(data: {
  name?: string;
  nickname: string;
  email?: string;
  employeeId?: string;
  role?: string;
  color?: string;
}) {
  const sortOrder = (await teamMembersTable.maxOf("sortOrder")) + 1;
  return teamMembersTable.create({
    id: createId(),
    name: data.name?.trim() ?? "",
    nickname: data.nickname,
    email: data.email?.trim() ?? "",
    employeeId: data.employeeId?.trim() ?? "",
    role: data.role ?? "member",
    color: data.color ?? "#3B82F6",
    isActive: true,
    sortOrder,
  });
}

export async function updateTeamMember(
  id: string,
  data: Partial<
    Pick<
      ExcelTeamMember,
      | "name"
      | "nickname"
      | "email"
      | "employeeId"
      | "role"
      | "color"
      | "isActive"
      | "sortOrder"
    >
  >,
) {
  return teamMembersTable.update(id, data);
}

export async function deleteTeamMember(id: string) {
  await Promise.all([
    tasksTable.updateMany((task) => task.assigneeId === id, { assigneeId: null }),
    tasksTable.updateMany((task) => task.ownerId === id, { ownerId: null }),
    taskAssigneesTable.deleteWhere((entry) => entry.teamMemberId === id),
  ]);
  await teamMembersTable.delete(id);
}

export async function listTaskTypes() {
  const types = await taskTypesTable.getAll();
  return types.sort((a, b) => a.sortOrder - b.sortOrder);
}

export async function createTaskType(data: { name: string; color?: string }) {
  const name = data.name.trim();
  if (!name) throw new Error("Task type name is required");
  const existing = await taskTypesTable.getAll();
  if (existing.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
    throw new Error("Task type already exists");
  }
  const sortOrder = (await taskTypesTable.maxOf("sortOrder")) + 1;
  return taskTypesTable.create({
    id: createId(),
    name,
    color: data.color ?? "#6B7280",
    sortOrder,
  });
}

export async function updateTaskType(
  id: string,
  data: Partial<Pick<ExcelTaskTypeOption, "name" | "color" | "sortOrder">>,
) {
  const existing = await taskTypesTable.findById(id);
  if (!existing) throw new Error(`Task type not found: ${id}`);

  const payload: Partial<ExcelTaskTypeOption> = {};
  if (data.color !== undefined) payload.color = data.color;
  if (data.sortOrder !== undefined) payload.sortOrder = data.sortOrder;
  if (data.name !== undefined) {
    const name = data.name.trim();
    if (!name) throw new Error("Task type name is required");
    const all = await taskTypesTable.getAll();
    if (
      all.some(
        (item) =>
          item.id !== id && item.name.toLowerCase() === name.toLowerCase(),
      )
    ) {
      throw new Error("Task type already exists");
    }
    payload.name = name;
    if (name !== existing.name) {
      const tasks = await tasksTable.getAll();
      const fallback =
        all.find((item) => item.id !== id)?.name ?? DEFAULT_TASK_TYPES[0].name;
      for (const task of tasks) {
        const next = rewriteTaskTypeList(task.taskType, existing.name, name, fallback);
        if (next !== task.taskType) {
          await tasksTable.update(task.id, { taskType: next });
        }
      }
    }
  }

  return taskTypesTable.update(id, payload);
}

export async function deleteTaskType(id: string) {
  const all = await taskTypesTable.getAll();
  if (all.length <= 1) {
    throw new Error("ต้องเหลือ Task Type อย่างน้อย 1 รายการ");
  }
  const existing = all.find((item) => item.id === id);
  if (!existing) throw new Error(`Task type not found: ${id}`);

  const fallback =
    all.find((item) => item.id !== id)?.name ?? DEFAULT_TASK_TYPES[0].name;
  const tasks = await tasksTable.getAll();
  for (const task of tasks) {
    const next = rewriteTaskTypeList(
      task.taskType,
      existing.name,
      null,
      fallback,
    );
    if (next !== task.taskType) {
      await tasksTable.update(task.id, { taskType: next });
    }
  }
  await taskTypesTable.delete(id);
}

export async function getDefaultTaskType() {
  return taskTypesTable.findFirst({ key: "sortOrder", direction: "asc" });
}

export async function listTasks(projectId?: string | null) {
  await promotePrdTasksToDoneIfDue(promotePrdTasksToDone);
  const [
    tasks,
    histories,
    subtasks,
    assignments,
    members,
    subtaskAssignments,
    postReleaseChanges,
  ] = await Promise.all([
    tasksTable.getAll(),
    statusHistoriesTable.getAll(),
    subtasksTable.getAll(),
    taskAssigneesTable.getAll(),
    teamMembersTable.getAll(),
    subtaskAssigneesTable.getAll(),
    postReleaseChangesTable.getAll(),
  ]);

  // Migrate legacy single assigneeId into TaskAssignees when missing
  for (const task of tasks) {
    if (!task.assigneeId) continue;
    const hasLink = assignments.some((entry) => entry.taskId === task.id);
    if (hasLink) continue;
    const created = await taskAssigneesTable.create({
      id: createId(),
      taskId: task.id,
      teamMemberId: task.assigneeId,
      sortOrder: 0,
    });
    assignments.push(created);
  }

  const filtered = projectId
    ? tasks.filter((task) => task.projectId === projectId)
    : tasks;

  return Promise.all(
    filtered
      .sort((a, b) => a.sortOrder - b.sortOrder || b.createdAt.localeCompare(a.createdAt))
      .map((task) =>
        hydrateTask(
          task,
          histories,
          subtasks,
          assignments,
          members,
          subtaskAssignments,
          postReleaseChanges,
        ),
      ),
  );
}

export async function getTaskById(id: string) {
  const task = await tasksTable.findById(id);
  if (!task) return null;

  const [
    histories,
    subtasks,
    assignments,
    members,
    subtaskAssignments,
    postReleaseChanges,
  ] = await Promise.all([
    statusHistoriesTable.getAll(),
    subtasksTable.getAll(),
    taskAssigneesTable.getAll(),
    teamMembersTable.getAll(),
    subtaskAssigneesTable.getAll(),
    postReleaseChangesTable.getAll(),
  ]);

  let nextAssignments = assignments;
  if (
    task.assigneeId &&
    !assignments.some((entry) => entry.taskId === task.id)
  ) {
    const created = await taskAssigneesTable.create({
      id: createId(),
      taskId: task.id,
      teamMemberId: task.assigneeId,
      sortOrder: 0,
    });
    nextAssignments = [...assignments, created];
  }

  return hydrateTask(
    task,
    histories,
    subtasks,
    nextAssignments,
    members,
    subtaskAssignments,
    postReleaseChanges,
  );
}

export async function createTask(data: {
  name: string;
  description?: string;
  remarks?: string;
  source?: string;
  taskType?: string;
  taskTypes?: string[] | null;
  startDate?: string | null;
  endDate?: string | null;
  uatDate?: string | null;
  prdDate?: string | null;
  projectId: string;
  priorityId: string;
  statusId: string;
  assigneeId?: string | null;
  assigneeIds?: string[] | null;
  ownerId?: string | null;
  subtasks?: Array<string | { name?: string; assigneeIds?: string[] }> | null;
  sortOrder?: number;
}) {
  const project = await projectsTable.findById(data.projectId);
  if (!project) {
    throw new Error("Project not found");
  }

  const assigneeIds =
    normalizeAssigneeIds(data) ??
    (data.assigneeId ? [data.assigneeId] : []);
  const taskTypes =
    normalizeTaskTypes(data) ?? parseTaskTypes(data.taskType ?? "Back End");
  const pendingSubtasks = (data.subtasks ?? [])
    .map((item) => {
      if (typeof item === "string") {
        return { name: item.trim(), assigneeIds: [] as string[] };
      }
      return {
        name: (item?.name ?? "").trim(),
        assigneeIds: [...new Set((item?.assigneeIds ?? []).filter(Boolean))],
      };
    })
    .filter((item) => item.name);

  const task = await tasksTable.create({
    id: createId(),
    name: data.name,
    description: data.description ?? "",
    remarks: data.remarks ?? "",
    source: data.source ?? "",
    taskType: serializeTaskTypes(taskTypes),
    startDate: data.startDate ?? "",
    endDate: data.endDate ?? "",
    uatDate: data.uatDate ?? "",
    prdDate: data.prdDate ?? "",
    sortOrder: data.sortOrder ?? 0,
    projectId: data.projectId,
    priorityId: data.priorityId,
    statusId: data.statusId,
    assigneeId: assigneeIds[0] ?? null,
    ownerId: data.ownerId || null,
  });

  await syncTaskAssignees(task.id, assigneeIds);

  for (const [index, item] of pendingSubtasks.entries()) {
    const subtask = await subtasksTable.create({
      id: createId(),
      taskId: task.id,
      name: item.name,
      isDone: false,
      sortOrder: index,
    });
    if (item.assigneeIds.length > 0) {
      await syncSubtaskAssignees(subtask.id, item.assigneeIds, assigneeIds);
    }
  }

  await recordStatusChange({
    taskId: task.id,
    toStatusId: data.statusId,
  });

  const [
    histories,
    subtasks,
    assignments,
    members,
    subtaskAssignments,
    postReleaseChanges,
  ] = await Promise.all([
    statusHistoriesTable.getAll(),
    subtasksTable.getAll(),
    taskAssigneesTable.getAll(),
    teamMembersTable.getAll(),
    subtaskAssigneesTable.getAll(),
    postReleaseChangesTable.getAll(),
  ]);
  const latest = (await tasksTable.findById(task.id)) ?? task;
  return hydrateTask(
    latest,
    histories,
    subtasks,
    assignments,
    members,
    subtaskAssignments,
    postReleaseChanges,
  );
}

export async function updateTask(
  id: string,
  data: Partial<{
    name: string;
    description: string;
    remarks: string;
    source: string;
    taskType: string;
    taskTypes: string[] | null;
    startDate: string | null;
    endDate: string | null;
    uatDate: string | null;
    prdDate: string | null;
    priorityId: string;
    statusId: string;
    assigneeId: string | null;
    assigneeIds: string[] | null;
    ownerId: string | null;
    sortOrder: number;
    postReleaseReason: string | null;
  }>,
) {
  const existing = await tasksTable.findById(id);
  if (!existing) {
    throw new Error(`Task not found: ${id}`);
  }

  const [historiesBefore, statuses] = await Promise.all([
    statusHistoriesTable.getAll(),
    statusesTable.getAll(),
  ]);
  const existingStatus = statuses.find((item) => item.id === existing.statusId);
  const statusChanged =
    data.statusId !== undefined && data.statusId !== existing.statusId;
  const toStatus = statusChanged
    ? statuses.find((item) => item.id === data.statusId)
    : existingStatus;

  const reached = detectReachedMilestones({
    statusHistoryNames: historiesBefore
      .filter((entry) => entry.taskId === id)
      .map((entry) => entry.toStatusName),
    currentStatusName: existingStatus?.name,
    uatDate: existing.uatDate || null,
    prdDate: existing.prdDate || null,
  });
  assertStatusTransitionGates({
    ...reached,
    fromStatusName: existingStatus?.name ?? "",
    toStatusName: toStatus?.name ?? existingStatus?.name ?? "",
    statusChanged,
  });
  const postReleaseDrafts = buildPostReleaseChangeDrafts({
    ...reached,
    statusChanged,
    fromStatusName: existingStatus?.name ?? "",
    toStatusName: toStatus?.name ?? existingStatus?.name ?? "",
    fromUatDate: existing.uatDate || null,
    toUatDate: data.uatDate,
    uatDateProvided: data.uatDate !== undefined,
    fromPrdDate: existing.prdDate || null,
    toPrdDate: data.prdDate,
    prdDateProvided: data.prdDate !== undefined,
  });
  const postReleaseReason = assertPostReleaseReason(
    postReleaseDrafts,
    data.postReleaseReason,
  );

  const payload: Partial<ExcelTask> = {};
  if (data.name !== undefined) payload.name = data.name;
  if (data.description !== undefined) payload.description = data.description;
  if (data.remarks !== undefined) payload.remarks = data.remarks;
  if (data.source !== undefined) payload.source = data.source;
  const taskTypes = normalizeTaskTypes(data);
  if (taskTypes) {
    payload.taskType = serializeTaskTypes(taskTypes);
  }
  if (data.startDate !== undefined) payload.startDate = data.startDate ?? "";
  if (data.endDate !== undefined) payload.endDate = data.endDate ?? "";
  if (data.uatDate !== undefined) payload.uatDate = data.uatDate ?? "";
  if (data.prdDate !== undefined) payload.prdDate = data.prdDate ?? "";
  if (data.priorityId !== undefined) payload.priorityId = data.priorityId;
  if (data.statusId !== undefined) payload.statusId = data.statusId;
  if (data.sortOrder !== undefined) payload.sortOrder = data.sortOrder;
  if (data.ownerId !== undefined) payload.ownerId = data.ownerId || null;

  const assigneeIds = normalizeAssigneeIds(data);
  if (assigneeIds) {
    payload.assigneeId = assigneeIds[0] ?? null;
  } else if (data.assigneeId !== undefined) {
    payload.assigneeId = data.assigneeId;
  }

  if (statusChanged && data.statusId) {
    await recordStatusChange({
      taskId: id,
      fromStatusId: existing.statusId,
      toStatusId: data.statusId,
    });
  }

  if (postReleaseDrafts.length > 0) {
    const changedAt = new Date().toISOString();
    await postReleaseChangesTable.createMany(
      postReleaseDrafts.map((draft) => ({
        id: createId(),
        taskId: id,
        changeType: draft.changeType,
        fromValue: draft.fromValue,
        toValue: draft.toValue,
        reason: postReleaseReason,
        afterMilestone: draft.afterMilestone,
        changedAt,
      })),
    );
  }

  const task = await tasksTable.update(id, payload);

  if (assigneeIds) {
    await syncTaskAssignees(id, assigneeIds);
  } else if (data.assigneeId !== undefined) {
    await syncTaskAssignees(id, data.assigneeId ? [data.assigneeId] : []);
  }

  const [
    histories,
    subtasks,
    assignments,
    members,
    subtaskAssignments,
    postReleaseChanges,
  ] = await Promise.all([
    statusHistoriesTable.getAll(),
    subtasksTable.getAll(),
    taskAssigneesTable.getAll(),
    teamMembersTable.getAll(),
    subtaskAssigneesTable.getAll(),
    postReleaseChangesTable.getAll(),
  ]);
  const latest = (await tasksTable.findById(id)) ?? task;
  return hydrateTask(
    latest,
    histories,
    subtasks,
    assignments,
    members,
    subtaskAssignments,
    postReleaseChanges,
  );
}

export async function markTasksSource(ids: string[], source: string) {
  if (ids.length === 0) return 0;
  const idSet = new Set(ids);
  return tasksTable.patchMany((row) =>
    idSet.has(String(row.id)) ? { source } : null,
  );
}

export async function bulkUpdateTasks(
  ids: string[],
  data: {
    statusId?: string;
    startDate?: string | null;
    endDate?: string | null;
    uatDate?: string | null;
    prdDate?: string | null;
    postReleaseReason?: string | null;
  },
) {
  if (ids.length === 0) return { updated: 0 };

  const idSet = new Set(ids);
  const [allTasks, histories, statuses] = await Promise.all([
    tasksTable.getAll(),
    statusHistoriesTable.getAll(),
    statusesTable.getAll(),
  ]);
  const tasks = allTasks.filter((task) => idSet.has(String(task.id)));
  if (tasks.length === 0) return { updated: 0 };

  let toStatus: ExcelStatus | null = null;
  if (data.statusId !== undefined) {
    toStatus = statuses.find((item) => item.id === data.statusId) ?? null;
    if (!toStatus) throw new Error("Status not found");
  }

  const statusById = new Map(statuses.map((status) => [status.id, status]));
  const allDrafts = tasks.flatMap((task) => {
    const fromStatus = statusById.get(task.statusId);
    const reached = detectReachedMilestones({
      statusHistoryNames: histories
        .filter((entry) => entry.taskId === task.id)
        .map((entry) => entry.toStatusName),
      currentStatusName: fromStatus?.name,
      uatDate: task.uatDate || null,
      prdDate: task.prdDate || null,
    });
    const statusChanged =
      data.statusId !== undefined && data.statusId !== task.statusId;
    assertStatusTransitionGates({
      ...reached,
      fromStatusName: fromStatus?.name ?? "",
      toStatusName: toStatus?.name ?? fromStatus?.name ?? "",
      statusChanged,
    });
    return buildPostReleaseChangeDrafts({
      ...reached,
      statusChanged,
      fromStatusName: fromStatus?.name ?? "",
      toStatusName: toStatus?.name ?? fromStatus?.name ?? "",
      fromUatDate: task.uatDate || null,
      toUatDate: data.uatDate,
      uatDateProvided: data.uatDate !== undefined,
      fromPrdDate: task.prdDate || null,
      toPrdDate: data.prdDate,
      prdDateProvided: data.prdDate !== undefined,
    }).map((draft) => ({ taskId: task.id, ...draft }));
  });
  const postReleaseReason = assertPostReleaseReason(
    allDrafts,
    data.postReleaseReason,
  );

  const historyRows: Array<Omit<ExcelStatusHistory, "createdAt" | "updatedAt">> =
    [];
  const changedAt = new Date().toISOString();

  const updated = await tasksTable.patchMany((row) => {
    if (!idSet.has(String(row.id))) return null;

    const patch: Partial<ExcelTask> = {};
    if (data.startDate !== undefined) patch.startDate = data.startDate ?? "";
    if (data.endDate !== undefined) patch.endDate = data.endDate ?? "";
    if (data.uatDate !== undefined) patch.uatDate = data.uatDate ?? "";
    if (data.prdDate !== undefined) patch.prdDate = data.prdDate ?? "";

    if (data.statusId !== undefined && row.statusId !== data.statusId) {
      patch.statusId = data.statusId;
      const fromStatus = statusById.get(row.statusId);
      historyRows.push({
        id: createId(),
        taskId: String(row.id),
        fromStatusId: row.statusId,
        fromStatusName: fromStatus?.name ?? "",
        toStatusId: data.statusId,
        toStatusName: toStatus?.name ?? "",
        changedAt,
      });
    }

    return Object.keys(patch).length > 0 ? patch : null;
  });

  if (historyRows.length > 0) {
    await statusHistoriesTable.createMany(historyRows);
  }
  if (allDrafts.length > 0) {
    await postReleaseChangesTable.createMany(
      allDrafts.map((draft) => ({
        id: createId(),
        taskId: draft.taskId,
        changeType: draft.changeType,
        fromValue: draft.fromValue,
        toValue: draft.toValue,
        reason: postReleaseReason,
        afterMilestone: draft.afterMilestone,
        changedAt,
      })),
    );
  }

  return { updated };
}

export async function bulkDeleteTasks(ids: string[]) {
  if (ids.length === 0) return { deleted: 0 };
  const idSet = new Set(ids);

  const taskSubtasks = (await subtasksTable.getAll()).filter((entry) =>
    idSet.has(entry.taskId),
  );
  const subtaskIds = new Set(taskSubtasks.map((entry) => entry.id));

  await Promise.all([
    statusHistoriesTable.deleteWhere((entry) => idSet.has(entry.taskId)),
    postReleaseChangesTable.deleteWhere((entry) => idSet.has(entry.taskId)),
    subtaskAssigneesTable.deleteWhere((entry) =>
      subtaskIds.has(entry.subtaskId),
    ),
    subtasksTable.deleteWhere((entry) => idSet.has(entry.taskId)),
    taskAssigneesTable.deleteWhere((entry) => idSet.has(entry.taskId)),
  ]);
  const deleted = await tasksTable.deleteWhere((entry) =>
    idSet.has(String(entry.id)),
  );
  return { deleted };
}

export async function deleteTask(id: string) {
  const taskSubtasks = (await subtasksTable.getAll()).filter(
    (entry) => entry.taskId === id,
  );
  const subtaskIds = new Set(taskSubtasks.map((entry) => entry.id));
  await Promise.all([
    statusHistoriesTable.deleteWhere((entry) => entry.taskId === id),
    postReleaseChangesTable.deleteWhere((entry) => entry.taskId === id),
    subtaskAssigneesTable.deleteWhere((entry) => subtaskIds.has(entry.subtaskId)),
    subtasksTable.deleteWhere((entry) => entry.taskId === id),
    taskAssigneesTable.deleteWhere((entry) => entry.taskId === id),
  ]);
  await tasksTable.delete(id);
}

export async function createSubtask(data: {
  taskId: string;
  name: string;
  assigneeIds?: string[] | null;
}) {
  const task = await tasksTable.findById(data.taskId);
  if (!task) throw new Error("Task not found");

  const sortOrder = (await subtasksTable.maxOf("sortOrder")) + 1;
  const subtask = await subtasksTable.create({
    id: createId(),
    taskId: data.taskId,
    name: data.name.trim(),
    isDone: false,
    sortOrder,
  });

  if (data.assigneeIds !== undefined) {
    const allowed = await getTaskAssigneeIds(data.taskId);
    await syncSubtaskAssignees(subtask.id, data.assigneeIds ?? [], allowed);
  }

  return loadSubtaskWithAssignees(subtask);
}

export async function updateSubtask(
  id: string,
  data: Partial<{
    name: string;
    isDone: boolean;
    sortOrder: number;
    assigneeIds: string[] | null;
  }>,
) {
  const existing = await subtasksTable.findById(id);
  if (!existing) throw new Error(`Subtask not found: ${id}`);

  const payload: Partial<ExcelSubtask> = {};
  if (data.name !== undefined) payload.name = data.name.trim();
  if (data.isDone !== undefined) payload.isDone = data.isDone;
  if (data.sortOrder !== undefined) payload.sortOrder = data.sortOrder;
  const subtask = await subtasksTable.update(id, payload);

  if (data.assigneeIds !== undefined) {
    const allowed = await getTaskAssigneeIds(existing.taskId);
    await syncSubtaskAssignees(id, data.assigneeIds ?? [], allowed);
  }

  return loadSubtaskWithAssignees(subtask);
}

export async function deleteSubtask(id: string) {
  await subtaskAssigneesTable.deleteWhere((entry) => entry.subtaskId === id);
  await subtasksTable.delete(id);
}

export async function getDefaultStatus() {
  return statusesTable.findFirst({ key: "sortOrder", direction: "asc" });
}

export async function getDefaultPriority() {
  return prioritiesTable.findFirst({ key: "sortOrder", direction: "asc" });
}

export async function getDefaultProject() {
  return projectsTable.findFirst({ key: "sortOrder", direction: "asc" });
}

export async function getProjectById(id: string) {
  return projectsTable.findById(id);
}

type ExcelColorTheme = {
  id: string;
  label: string;
  description: string;
  paletteJson: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

const colorThemesTable = new ExcelTable<ExcelColorTheme>("ColorThemes", [
  "id",
  "label",
  "description",
  "paletteJson",
  "sortOrder",
  "createdAt",
  "updatedAt",
]);

function serializeExcelColorTheme(row: ExcelColorTheme) {
  return {
    id: row.id,
    label: row.label,
    description: row.description,
    palette: JSON.parse(row.paletteJson) as unknown,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listColorThemes() {
  const rows = await colorThemesTable.getAll();
  return rows
    .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt))
    .map(serializeExcelColorTheme);
}

export async function getColorThemeById(id: string) {
  const row = await colorThemesTable.findById(id);
  return row ? serializeExcelColorTheme(row) : null;
}

export async function createColorTheme(data: {
  id: string;
  label: string;
  description?: string;
  palette: unknown;
}) {
  const sortOrder = (await colorThemesTable.maxOf("sortOrder")) + 1;
  const row = await colorThemesTable.create({
    id: data.id,
    label: data.label,
    description: data.description ?? "",
    paletteJson: JSON.stringify(data.palette),
    sortOrder,
  });
  return serializeExcelColorTheme(row);
}

export async function updateColorTheme(
  id: string,
  data: Partial<{ label: string; description: string; palette: unknown }>,
) {
  const row = await colorThemesTable.update(id, {
    ...(data.label !== undefined ? { label: data.label } : {}),
    ...(data.description !== undefined ? { description: data.description } : {}),
    ...(data.palette !== undefined
      ? { paletteJson: JSON.stringify(data.palette) }
      : {}),
  });
  return serializeExcelColorTheme(row);
}

export async function deleteColorTheme(id: string) {
  await colorThemesTable.delete(id);
}

export async function ensureSheetStructure() {
  await Promise.all([
    projectsTable.ensureHeader(),
    prioritiesTable.ensureHeader(),
    statusesTable.ensureHeader(),
    teamMembersTable.ensureHeader(),
    taskTypesTable.ensureHeader(),
    tasksTable.ensureHeader(),
    statusHistoriesTable.ensureHeader(),
    subtasksTable.ensureHeader(),
    taskAssigneesTable.ensureHeader(),
    subtaskAssigneesTable.ensureHeader(),
  ]);
}

export async function seedDefaultData() {
  await ensureSheetStructure();

  const [projects, priorities, taskTypes] = await Promise.all([
    projectsTable.getAll(),
    prioritiesTable.getAll(),
    taskTypesTable.getAll(),
  ]);

  if (projects.length === 0) {
    await projectsTable.create({
      id: createId(),
      name: "FWF Task Manager",
      description: "Foreigner Worker Fund",
      color: "#6BB82A",
      theme: "grass",
      sortOrder: 0,
    });
  }

  if (priorities.length === 0) {
    const defaults = [
      { label: "P0", color: "#EF4444", sortOrder: 0 },
      { label: "P1", color: "#F97316", sortOrder: 1 },
      { label: "P2", color: "#6B7280", sortOrder: 2 },
    ];
    for (const priority of defaults) {
      await prioritiesTable.create({ id: createId(), ...priority });
    }
  }

  await ensureDefaultStatuses();

  if (taskTypes.length === 0) {
    for (const type of DEFAULT_TASK_TYPES) {
      await taskTypesTable.create({ id: createId(), ...type });
    }
  } else {
    for (const type of DEFAULT_TASK_TYPES) {
      const existing = taskTypes.find((item) => item.name === type.name);
      if (existing) {
        await taskTypesTable.update(existing.id, { color: type.color });
      }
    }
  }
}
