"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DateInput } from "@/components/ui/date-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AssigneeMultiSelect } from "@/components/assignee-multi-select";
import {
  PendingSubtasksEditor,
  type PendingSubtask,
} from "@/components/pending-subtasks-editor";
import { PostReleaseReasonDialog } from "@/components/post-release-reason-dialog";
import { SubtaskAssigneePicker } from "@/components/subtask-assignee-picker";
import { TaskActivityPanel } from "@/components/task-activity-panel";
import { TaskLinksPanel } from "@/components/task-links-panel";
import { TaskTypeMultiSelect } from "@/components/task-type-multi-select";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import { TextLinks } from "@/components/ui/linkified-text";
import { LoadingButtonContent } from "@/components/ui/loading";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  readCurrentMemberId,
  readMemberSession,
} from "@/lib/current-member";
import {
  HOLD_STATUS_NAME,
  MODIFY_STATUS_NAME,
} from "@/lib/default-statuses";
import {
  canCreateOrEditTasks,
  isOwnTask,
  statusChangeDeniedReason,
  canDeleteTasks,
} from "@/lib/roles";
import {
  getPostReleaseReworkGateError,
  isPostReleaseFlowChange,
  isReleasedLaneStatus,
  taskHasReachedRelease,
} from "@/lib/post-release-change";
import type {
  Priority,
  Status,
  Subtask,
  Task,
  TaskType,
  TaskTypeOption,
  TeamMember,
} from "@/lib/types";
import { parseTaskTypes } from "@/lib/task-types";
import { taskSourceLabel } from "@/lib/task-source";
import { cn } from "@/lib/utils";
import {
  Bell,
  BellOff,
  Check,
  CheckSquare,
  Link2,
  Plus,
  Trash2,
} from "lucide-react";

interface TaskFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task?: Task | null;
  statuses: Status[];
  priorities: Priority[];
  teamMembers: TeamMember[];
  taskTypes: TaskTypeOption[];
  projectTasks?: Task[];
  projectId?: string;
  defaultStatusId?: string;
  onSaved: () => void;
}

const emptyForm = {
  name: "",
  description: "",
  remarks: "",
  taskType: "Back End" as TaskType,
  taskTypes: ["Back End"] as TaskType[],
  startDate: "",
  endDate: "",
  uatDate: "",
  prdDate: "",
  priorityId: "",
  statusId: "",
  assigneeIds: [] as string[],
  ownerId: "",
};

export function TaskFormDialog({
  open,
  onOpenChange,
  task,
  statuses,
  priorities,
  teamMembers,
  taskTypes,
  projectTasks = [],
  projectId,
  defaultStatusId,
  onSaved,
}: TaskFormDialogProps) {
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [postReleaseReasonOpen, setPostReleaseReasonOpen] = useState(false);
  const [pendingPayload, setPendingPayload] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [pendingSubtasks, setPendingSubtasks] = useState<PendingSubtask[]>([]);
  const [newSubtaskName, setNewSubtaskName] = useState("");
  const [newSubtaskAssigneeIds, setNewSubtaskAssigneeIds] = useState<string[]>(
    [],
  );
  const [addingSubtask, setAddingSubtask] = useState(false);
  const [updatingSubtaskId, setUpdatingSubtaskId] = useState<string | null>(
    null,
  );
  const [dialogTab, setDialogTab] = useState("details");
  const [watching, setWatching] = useState(false);
  const [watchBusy, setWatchBusy] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const session = readMemberSession();
  const canEdit = canCreateOrEditTasks(session?.role ?? "viewer");
  const canDelete = canDeleteTasks(session?.role ?? "viewer");
  const sessionRole = session?.role ?? "viewer";
  // Viewers may only move their own task to In Progress / UAT.
  const viewerCanMoveStatus =
    !canEdit && Boolean(task) && isOwnTask(task ?? {}, session?.id);
  function statusOptionDisabled(statusId: string, statusName: string) {
    if (canEdit || !task || statusId === task.statusId) return false;
    return (
      statusChangeDeniedReason(sessionRole, {
        ownTask: viewerCanMoveStatus,
        nextStatusName: statusName,
      }) !== null
    );
  }

  const parentAssignees = teamMembers.filter((member) =>
    form.assigneeIds.includes(member.id),
  );
  const activeMembers = teamMembers.filter((member) => member.isActive);

  useEffect(() => {
    if (!open) return;

    setDialogTab("details");

    if (task) {
      setForm({
        name: task.name,
        description: task.description,
        remarks: task.remarks,
        taskType: (task.taskTypes?.[0] ?? task.taskType) as TaskType,
        taskTypes:
          task.taskTypes?.length > 0
            ? task.taskTypes
            : parseTaskTypes(task.taskType),
        startDate: task.startDate ? task.startDate.slice(0, 10) : "",
        endDate: task.endDate ? task.endDate.slice(0, 10) : "",
        uatDate: task.uatDate ? task.uatDate.slice(0, 10) : "",
        prdDate: task.prdDate ? task.prdDate.slice(0, 10) : "",
        priorityId: task.priorityId,
        statusId: task.statusId,
        assigneeIds:
          task.assignees?.length > 0
            ? task.assignees.map((member) => member.id)
            : task.assigneeId
              ? [task.assigneeId]
              : [],
        ownerId: task.ownerId ?? task.owner?.id ?? "",
      });
      setSubtasks(
        (task.subtasks ?? []).map((item) => ({
          ...item,
          assignees: item.assignees ?? [],
        })),
      );
      setPendingSubtasks([]);
      setNewSubtaskName("");
      setNewSubtaskAssigneeIds([]);

      const currentId = readCurrentMemberId();
      if (currentId) {
        void fetch(`/api/tasks/${task.id}/watch`)
          .then(async (response) => {
            if (!response.ok) return [] as TeamMember[];
            return (await response.json()) as TeamMember[];
          })
          .then((watchers) => {
            setWatching(watchers.some((member) => member.id === currentId));
          });
      } else {
        setWatching(false);
      }
      return;
    }

    setForm({
      ...emptyForm,
      taskType: taskTypes[0]?.name ?? "Back End",
      taskTypes: [taskTypes[0]?.name ?? "Back End"],
      priorityId: priorities[0]?.id ?? "",
      statusId: defaultStatusId ?? statuses[0]?.id ?? "",
    });
    setSubtasks([]);
    setPendingSubtasks([]);
    setNewSubtaskName("");
    setNewSubtaskAssigneeIds([]);
    setWatching(false);
    setFormError(null);
  }, [open, task, priorities, statuses, taskTypes, defaultStatusId]);

  const [formError, setFormError] = useState<string | null>(null);

  async function copyTaskLink() {
    if (!task) return;
    const url = `${window.location.origin}/tasks?project=${encodeURIComponent(task.projectId)}&task=${encodeURIComponent(task.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      setFormError("คัดลอกลิงก์ไม่สำเร็จ");
    }
  }

  async function toggleWatch() {
    if (!task || watchBusy) return;
    const currentId = readCurrentMemberId();
    if (!currentId) {
      setFormError("เข้าสู่ระบบด้วยเลขพนักงานก่อน Watch");
      return;
    }
    setWatchBusy(true);
    setFormError(null);
    try {
      const response = await fetch(`/api/tasks/${task.id}/watch`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamMemberId: currentId,
          watching: !watching,
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        setFormError(data?.error ?? "อัปเดต Watch ไม่สำเร็จ");
        return;
      }
      setWatching(!watching);
    } finally {
      setWatchBusy(false);
    }
  }

  useEffect(() => {
    const allowed = new Set(form.assigneeIds);
    setPendingSubtasks((current) =>
      current.map((item) => ({
        ...item,
        assigneeIds: item.assigneeIds.filter((id) => allowed.has(id)),
      })),
    );
    setNewSubtaskAssigneeIds((current) =>
      current.filter((id) => allowed.has(id)),
    );
    setSubtasks((current) =>
      current.map((item) => ({
        ...item,
        assignees: (item.assignees ?? []).filter((member) =>
          allowed.has(member.id),
        ),
      })),
    );
  }, [form.assigneeIds]);

  async function handleDelete() {
    if (!task || deleting || saving) return;

    setDeleting(true);
    try {
      const response = await fetch(`/api/tasks/${task.id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        setDeleteConfirmOpen(false);
        setFormError(data?.error ?? "ลบ task ไม่สำเร็จ");
        return;
      }
      setDeleteConfirmOpen(false);
      onSaved();
      onOpenChange(false);
    } finally {
      setDeleting(false);
    }
  }

  async function saveTask(
    payload: Record<string, unknown>,
    postReleaseReason?: string,
  ) {
    setSaving(true);
    try {
      const response = await fetch(
        task ? `/api/tasks/${task.id}` : "/api/tasks",
        {
          method: task ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...payload,
            ...(postReleaseReason
              ? { postReleaseReason }
              : {}),
          }),
        },
      );
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        setFormError(data?.error ?? "บันทึก task ไม่สำเร็จ");
        return false;
      }
      setPostReleaseReasonOpen(false);
      setPendingPayload(null);
      onSaved();
      onOpenChange(false);
      return true;
    } finally {
      setSaving(false);
    }
  }

  async function saveViewerStatus() {
    if (!task || form.statusId === task.statusId) return;
    const nextStatus =
      statuses.find((item) => item.id === form.statusId)?.name ?? "";
    const denied = statusChangeDeniedReason(sessionRole, {
      ownTask: viewerCanMoveStatus,
      nextStatusName: nextStatus,
    });
    const gateError =
      denied ??
      getPostReleaseReworkGateError({
        task,
        nextStatusName: nextStatus,
        statusChanged: true,
      });
    if (gateError) {
      setFormError(gateError);
      return;
    }
    const payload = { statusId: form.statusId };
    if (
      isPostReleaseFlowChange({
        task,
        nextStatusId: form.statusId,
        statusProvided: true,
      })
    ) {
      setPendingPayload(payload);
      setPostReleaseReasonOpen(true);
      return;
    }
    await saveTask(payload);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!canEdit) return;

    const draftName = newSubtaskName.trim();
    const createSubtasks = !task
      ? draftName
        ? [
            ...pendingSubtasks,
            { name: draftName, assigneeIds: newSubtaskAssigneeIds },
          ]
        : pendingSubtasks
      : undefined;

    const payload = {
      ...form,
      projectId: task?.projectId ?? projectId,
      assigneeIds: form.assigneeIds,
      taskTypes: form.taskTypes,
      ...(createSubtasks ? { subtasks: createSubtasks } : {}),
      startDate: form.startDate || null,
      endDate: form.endDate || null,
      uatDate: form.uatDate || null,
      prdDate: form.prdDate || null,
      ownerId: form.ownerId || null,
    };

    if (task) {
      const nextStatus =
        statuses.find((item) => item.id === form.statusId)?.name ?? "";
      const gateError = getPostReleaseReworkGateError({
        task,
        nextStatusName: nextStatus,
        statusChanged: form.statusId !== task.statusId,
      });
      if (gateError) {
        setFormError(gateError);
        return;
      }

      if (
        isPostReleaseFlowChange({
          task,
          nextStatusId: form.statusId,
          nextUatDate: form.uatDate || null,
          nextPrdDate: form.prdDate || null,
          statusProvided: true,
          uatDateProvided: true,
          prdDateProvided: true,
        })
      ) {
        setPendingPayload(payload);
        setPostReleaseReasonOpen(true);
        return;
      }
    }

    await saveTask(payload);
  }

  async function addSubtask() {
    if (!task || !newSubtaskName.trim()) return;
    setAddingSubtask(true);
    const response = await fetch(`/api/tasks/${task.id}/subtasks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newSubtaskName.trim(),
        assigneeIds: newSubtaskAssigneeIds,
      }),
    });
    setAddingSubtask(false);

    if (!response.ok) return;
    const created = (await response.json()) as Subtask;
    setSubtasks((current) => [...current, created]);
    setNewSubtaskName("");
    setNewSubtaskAssigneeIds([]);
    onSaved();
  }

  function addPendingSubtask() {
    const name = newSubtaskName.trim();
    if (!name) return;
    setPendingSubtasks((current) => [
      ...current,
      { name, assigneeIds: newSubtaskAssigneeIds },
    ]);
    setNewSubtaskName("");
    setNewSubtaskAssigneeIds([]);
  }

  async function toggleSubtask(subtask: Subtask) {
    setUpdatingSubtaskId(subtask.id);
    const response = await fetch(`/api/subtasks/${subtask.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isDone: !subtask.isDone }),
    });
    setUpdatingSubtaskId(null);

    if (!response.ok) return;
    const updated = (await response.json()) as Subtask;
    setSubtasks((current) =>
      current.map((item) => (item.id === updated.id ? updated : item)),
    );
    onSaved();
  }

  async function updateSubtaskAssignees(
    subtask: Subtask,
    assigneeIds: string[],
  ) {
    setUpdatingSubtaskId(subtask.id);
    const response = await fetch(`/api/subtasks/${subtask.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assigneeIds }),
    });
    setUpdatingSubtaskId(null);

    if (!response.ok) return;
    const updated = (await response.json()) as Subtask;
    setSubtasks((current) =>
      current.map((item) => (item.id === updated.id ? updated : item)),
    );
    onSaved();
  }

  async function removeSubtask(subtaskId: string) {
    setUpdatingSubtaskId(subtaskId);
    const response = await fetch(`/api/subtasks/${subtaskId}`, {
      method: "DELETE",
    });
    setUpdatingSubtaskId(null);

    if (!response.ok) return;
    setSubtasks((current) => current.filter((item) => item.id !== subtaskId));
    onSaved();
  }

  const doneCount = subtasks.filter((item) => item.isDone).length;
  const fieldLabelClass = "mb-1 block text-caption font-medium text-slate-500";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent variant="sheet">
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={handleSubmit}
        >
          <DialogHeader className="mb-0 shrink-0 border-b border-slate-100 px-5 py-4 pr-12">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <span>{task ? "แก้ไข Task" : "สร้าง Task ใหม่"}</span>
                  {task && taskSourceLabel(task.source) ? (
                    <span
                      className="rounded-md bg-sky-50 px-1.5 py-0.5 text-micro font-semibold text-sky-700"
                      title="นำเข้าจาก Google Sheet"
                    >
                      {taskSourceLabel(task.source)}
                    </span>
                  ) : null}
                </DialogTitle>
                <DialogDescription>
                  กรอกรายละเอียดงานของโปรเจกต์
                </DialogDescription>
              </div>
              {task ? (
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-live="polite"
                    onClick={() => void copyTaskLink()}
                  >
                    {linkCopied ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        คัดลอกแล้ว
                      </>
                    ) : (
                      <>
                        <Link2 className="h-3.5 w-3.5" />
                        คัดลอกลิงก์
                      </>
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={watchBusy}
                    onClick={() => void toggleWatch()}
                  >
                    {watching ? (
                      <>
                        <Bell className="h-3.5 w-3.5" />
                        Watching
                      </>
                    ) : (
                      <>
                        <BellOff className="h-3.5 w-3.5" />
                        Watch
                      </>
                    )}
                  </Button>
                </div>
              ) : null}
            </div>
          </DialogHeader>

          {formError ? (
            <div className="mx-5 mt-3 flex shrink-0 items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              <span>{formError}</span>
              <button
                type="button"
                className="shrink-0 font-medium underline-offset-2 hover:underline"
                onClick={() => setFormError(null)}
              >
                ปิด
              </button>
            </div>
          ) : null}

          {task ? (
            <div className="shrink-0 border-b border-slate-100 px-5 pt-2">
              <Tabs value={dialogTab} onValueChange={setDialogTab}>
                <TabsList className="h-9">
                  <TabsTrigger value="details" className="text-xs">
                    รายละเอียด
                  </TabsTrigger>
                  <TabsTrigger value="activity" className="text-xs">
                    Activity
                  </TabsTrigger>
                  <TabsTrigger value="links" className="text-xs">
                    Links
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
          ) : null}

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-5 py-4">
            {task && dialogTab === "activity" ? (
              <TaskActivityPanel task={task} />
            ) : null}
            {task && dialogTab === "links" ? (
              <TaskLinksPanel task={task} projectTasks={projectTasks} />
            ) : null}
            <div
              className={cn(
                "space-y-3",
                task && dialogTab !== "details" ? "hidden" : "",
              )}
            >
            <div>
              <Label htmlFor="name" className={fieldLabelClass}>
                Task Name
              </Label>
              <Input
                id="name"
                required
                value={form.name}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    name: event.target.value,
                  }))
                }
              />
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <Label htmlFor="priority" className={fieldLabelClass}>
                  Priority
                </Label>
                <Select
                  id="priority"
                  value={form.priorityId}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      priorityId: event.target.value,
                    }))
                  }
                >
                  {priorities.map((priority) => (
                    <option key={priority.id} value={priority.id}>
                      {priority.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="status" className={fieldLabelClass}>
                  Status
                </Label>
                <Select
                  id="status"
                  value={form.statusId}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      statusId: event.target.value,
                    }))
                  }
                >
                  {statuses.map((status) => (
                    <option
                      key={status.id}
                      value={status.id}
                      disabled={statusOptionDisabled(status.id, status.name)}
                    >
                      {status.name}
                    </option>
                  ))}
                </Select>
                {viewerCanMoveStatus ? (
                  <p className="mt-1 text-[11px] leading-snug text-slate-500">
                    Viewer ย้ายงานของตัวเองได้เฉพาะ In Progress หรือ UAT
                  </p>
                ) : null}
                {(() => {
                  if (!task || !isReleasedLaneStatus(task.status?.name)) {
                    return null;
                  }
                  const reached = taskHasReachedRelease(task);
                  if (!reached.hasReachedUat && !reached.hasReachedPrd) {
                    return null;
                  }
                  return (
                    <p className="mt-1 text-[11px] leading-snug text-slate-500">
                      ถ้าจะย้อนไปแก้ ให้เลือก {MODIFY_STATUS_NAME} ก่อน
                      — {HOLD_STATUS_NAME} ใช้ได้เฉพาะจาก Backlog / In Progress /{" "}
                      UAT
                    </p>
                  );
                })()}
              </div>
              <div>
                <Label htmlFor="owner" className={fieldLabelClass}>
                  ผู้ดูแล
                </Label>
                <Select
                  id="owner"
                  value={form.ownerId}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      ownerId: event.target.value,
                    }))
                  }
                >
                  <option value="">— ไม่ระบุ —</option>
                  {activeMembers.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.nickname}
                      {member.name ? ` (${member.name})` : ""}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <span className={fieldLabelClass}>ตำแหน่ง / หน้าที่</span>
                <TaskTypeMultiSelect
                  options={taskTypes}
                  value={form.taskTypes}
                  onChange={(selected) =>
                    setForm((current) => ({
                      ...current,
                      taskTypes: selected,
                      taskType: selected[0] ?? taskTypes[0]?.name ?? "Back End",
                    }))
                  }
                />
              </div>
            </div>

            <div>
              <span className={fieldLabelClass}>Assigned to</span>
              <AssigneeMultiSelect
                compact
                members={activeMembers}
                value={form.assigneeIds}
                onChange={(assigneeIds) =>
                  setForm((current) => ({ ...current, assigneeIds }))
                }
              />
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <DateInput
                compact
                id="startDate"
                label="วันเริ่ม"
                value={form.startDate}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    startDate: event.target.value,
                  }))
                }
                max={form.endDate || undefined}
              />
              <DateInput
                compact
                id="endDate"
                label="วันสิ้นสุด"
                value={form.endDate}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    endDate: event.target.value,
                  }))
                }
                min={form.startDate || undefined}
              />
              <DateInput
                compact
                id="uatDate"
                label="Timeline UAT"
                value={form.uatDate}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    uatDate: event.target.value,
                  }))
                }
              />
              <DateInput
                compact
                id="prdDate"
                label="Timeline PRD"
                value={form.prdDate}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    prdDate: event.target.value,
                  }))
                }
              />
            </div>

            <div className="space-y-3 border-t border-slate-100 pt-3">
              <div>
                <Label htmlFor="description" className={fieldLabelClass}>
                  Description
                </Label>
                <Textarea
                  id="description"
                  placeholder="รายละเอียดงาน ขอบเขต หรือขั้นตอนที่เกี่ยวข้อง"
                  value={form.description}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      description: event.target.value,
                    }))
                  }
                  rows={6}
                  className="min-h-[9rem] resize-y leading-relaxed"
                />
                <TextLinks text={form.description} />
              </div>
              <div>
                <Label htmlFor="remarks" className={fieldLabelClass}>
                  Remarks
                </Label>
                <Textarea
                  id="remarks"
                  placeholder="หมายเหตุสั้น ๆ เช่น รอบ UAT / จากตึก / ข้อสังเกต"
                  value={form.remarks}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      remarks: event.target.value,
                    }))
                  }
                  rows={3}
                  className="min-h-[5.5rem] resize-y leading-relaxed"
                />
                <TextLinks text={form.remarks} />
              </div>
            </div>

            {task ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
                    <CheckSquare className="h-4 w-4 text-slate-500" />
                    Subtasks
                  </div>
                  <span className="text-xs text-slate-500">
                    {doneCount}/{subtasks.length} เสร็จ
                  </span>
                </div>

                <div className="mb-2 space-y-1.5">
                  {subtasks.length === 0 ? (
                    <p className="text-xs text-slate-500">ยังไม่มี subtask</p>
                  ) : (
                    subtasks.map((subtask) => (
                      <div
                        key={subtask.id}
                        className="space-y-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1.5"
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={subtask.isDone}
                            disabled={updatingSubtaskId === subtask.id}
                            onChange={() => toggleSubtask(subtask)}
                            className="h-4 w-4 rounded border-slate-300 text-primary accent-primary focus:ring-primary/30"
                          />
                          <span
                            className={cn(
                              "min-w-0 flex-1 text-sm",
                              subtask.isDone
                                ? "text-slate-400 line-through"
                                : "text-slate-800",
                            )}
                          >
                            {subtask.name}
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0"
                            disabled={updatingSubtaskId === subtask.id}
                            onClick={() => removeSubtask(subtask.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-500" />
                          </Button>
                        </div>
                        <SubtaskAssigneePicker
                          members={parentAssignees}
                          value={(subtask.assignees ?? []).map(
                            (member) => member.id,
                          )}
                          disabled={updatingSubtaskId === subtask.id}
                          onChange={(assigneeIds) =>
                            updateSubtaskAssignees(subtask, assigneeIds)
                          }
                        />
                      </div>
                    ))
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex gap-2">
                    <Input
                      placeholder="เพิ่ม subtask..."
                      value={newSubtaskName}
                      onChange={(event) =>
                        setNewSubtaskName(event.target.value)
                      }
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          addSubtask();
                        }
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      disabled={addingSubtask || !newSubtaskName.trim()}
                      onClick={addSubtask}
                      aria-label="เพิ่ม subtask"
                      title="เพิ่ม subtask"
                    >
                      <LoadingButtonContent
                        loading={addingSubtask}
                        loadingText="..."
                      >
                        <Plus className="h-4 w-4" />
                      </LoadingButtonContent>
                    </Button>
                  </div>
                  <SubtaskAssigneePicker
                    members={parentAssignees}
                    value={newSubtaskAssigneeIds}
                    onChange={setNewSubtaskAssigneeIds}
                    disabled={addingSubtask}
                  />
                </div>
              </div>
            ) : (
              <PendingSubtasksEditor
                compact
                items={pendingSubtasks}
                draft={newSubtaskName}
                onDraftChange={setNewSubtaskName}
                draftAssigneeIds={newSubtaskAssigneeIds}
                onDraftAssigneeIdsChange={setNewSubtaskAssigneeIds}
                availableMembers={parentAssignees}
                onAdd={addPendingSubtask}
                onRemove={(index) =>
                  setPendingSubtasks((current) =>
                    current.filter((_, itemIndex) => itemIndex !== index),
                  )
                }
                onChangeAssignees={(index, assigneeIds) =>
                  setPendingSubtasks((current) =>
                    current.map((item, itemIndex) =>
                      itemIndex === index ? { ...item, assigneeIds } : item,
                    ),
                  )
                }
              />
            )}

            {task ? (
              <div className="space-y-3">
                {(() => {
                  const reached = taskHasReachedRelease(task);
                  if (!reached.hasReachedUat && !reached.hasReachedPrd) {
                    return null;
                  }
                  return (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      Task นี้เคยขึ้น UAT/PRD แล้ว — การปรับสถานะ/วันที่ต้องใส่เหตุผล
                      และถ้าจะย้อนไปแก้ต้องเข้า {MODIFY_STATUS_NAME} ก่อน
                      ({HOLD_STATUS_NAME} ได้เฉพาะจาก Backlog / In Progress / UAT)
                      — ดู Comment/History ที่แท็บ Activity
                    </p>
                  );
                })()}
              </div>
            ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-200 bg-white px-5 py-3">
            {task && canDelete ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
                disabled={saving || deleting}
                onClick={() => setDeleteConfirmOpen(true)}
              >
                <LoadingButtonContent
                  loading={deleting}
                  loadingText="กำลังลบ..."
                >
                  <Trash2 className="h-4 w-4" />
                  ลบ
                </LoadingButtonContent>
              </Button>
            ) : (
              <span />
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={saving || deleting}
                onClick={() => onOpenChange(false)}
              >
                ยกเลิก
              </Button>
              {canEdit ? (
                <Button type="submit" size="sm" disabled={saving || deleting}>
                  <LoadingButtonContent
                    loading={saving}
                    loadingText="กำลังบันทึก..."
                  >
                    บันทึก
                  </LoadingButtonContent>
                </Button>
              ) : viewerCanMoveStatus ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={saving || form.statusId === task?.statusId}
                  onClick={() => void saveViewerStatus()}
                >
                  <LoadingButtonContent
                    loading={saving}
                    loadingText="กำลังบันทึก..."
                  >
                    บันทึกสถานะ
                  </LoadingButtonContent>
                </Button>
              ) : (
                <p className="self-center text-xs text-slate-500">
                  Viewer ดูได้อย่างเดียว
                </p>
              )}
            </div>
          </div>
        </form>
      </DialogContent>

      <ConfirmDialog
        open={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
        title={`ลบ task "${task?.name ?? ""}"?`}
        description="การลบนี้ย้อนกลับไม่ได้"
        confirmLabel="ลบ"
        loading={deleting}
        onConfirm={handleDelete}
      />

      <PostReleaseReasonDialog
        open={postReleaseReasonOpen}
        onOpenChange={(open) => {
          if (saving) return;
          setPostReleaseReasonOpen(open);
          if (!open) setPendingPayload(null);
        }}
        loading={saving}
        onConfirm={async (reason) => {
          if (!pendingPayload) return;
          await saveTask(pendingPayload, reason);
        }}
      />
    </Dialog>
  );
}
