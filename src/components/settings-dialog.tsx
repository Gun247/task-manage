"use client";

import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ColorTray, normalizeHex } from "@/components/ui/color-tray";
import { Input, Label, Select } from "@/components/ui/input";
import { LoadingButtonContent } from "@/components/ui/loading";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ThemeManager } from "@/components/theme-manager";
import { ProjectThemeField } from "@/components/theme-picker";
import { DEFAULT_THEME_ID, themeAccentColor } from "@/lib/themes";
import type {
  Priority,
  Project,
  Status,
  TaskTypeOption,
  TeamMember,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  getReservedStatusNameError,
  getStatusDescription,
  HOLD_STATUS_NAME,
  isDefaultStatusName,
  MODIFY_STATUS_NAME,
} from "@/lib/default-statuses";
import {
  MEMBER_ROLES,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  parseMemberRole,
  type MemberRole,
} from "@/lib/roles";
import {
  ArrowLeft,
  Check,
  Flag,
  Gauge,
  GripVertical,
  Layers,
  Palette,
  Pencil,
  Plus,
  Search,
  Settings2,
  Tags,
  Trash2,
  UserRound,
  Users,
  X,
} from "lucide-react";

const ROLE_BADGE_CLASS: Record<MemberRole, string> = {
  administrator: "bg-violet-50 text-violet-700 ring-violet-200/80",
  member: "bg-sky-50 text-sky-700 ring-sky-200/80",
  viewer: "bg-slate-100 text-slate-600 ring-slate-200/80",
};

const COLOR_OPTIONS = [
  "#EF4444",
  "#F97316",
  "#22C55E",
  "#3B82F6",
  "#8B5CF6",
  "#EC4899",
  "#6BB82A",
  "#6B7280",
] as const;

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  statuses: Status[];
  teamMembers: TeamMember[];
  priorities: Priority[];
  taskTypes: TaskTypeOption[];
  project?: Project | null;
  onChanged: () => void;
}

function memberInitials(nickname: string) {
  const parts = nickname.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

function SortableStatusRow({
  status,
  deleting,
  editing,
  busy,
  onDelete,
  onEdit,
}: {
  status: Status;
  deleting: boolean;
  editing: boolean;
  busy: boolean;
  onDelete: () => void;
  onEdit: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: status.id });
  const description = getStatusDescription(status.name);
  const isDefault = isDefaultStatusName(status.name);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2.5",
        editing
          ? "border-primary/40 bg-primary/5 ring-1 ring-primary/20"
          : "border-slate-200 bg-white",
        isDragging && "z-10 border-primary/40 shadow-md",
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          className="cursor-grab touch-none rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 active:cursor-grabbing"
          aria-label={`ลากเพื่อเรียง ${status.name}`}
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-4 w-4" />
        </button>
        <span
          className="h-3.5 w-3.5 shrink-0 rounded-full"
          style={{ backgroundColor: status.color }}
        />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-medium text-slate-800">
              {status.name}
            </span>
            {isDefault ? (
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-micro font-medium text-slate-500">
                default
              </span>
            ) : null}
          </div>
          {description ? (
            <p className="truncate text-xs text-slate-500">{description}</p>
          ) : null}
        </div>
      </div>
      {isDefault ? (
        <span className="shrink-0 px-2 text-micro text-slate-400">
          แก้ไขไม่ได้
        </span>
      ) : (
        <div className="flex shrink-0 items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onEdit}
            disabled={deleting || busy}
            aria-label={`แก้ไข ${status.name}`}
          >
            <Pencil className="h-4 w-4 text-slate-500" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={deleting || busy}
            onClick={onDelete}
            aria-label={`ลบ ${status.name}`}
          >
            <LoadingButtonContent loading={deleting} loadingText="">
              <Trash2 className="h-4 w-4 text-red-500" />
            </LoadingButtonContent>
          </Button>
        </div>
      )}
    </div>
  );
}

function Field({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <Label htmlFor={id} className="mb-1 text-xs text-slate-500">
        {label}
      </Label>
      {children}
    </div>
  );
}

export function SettingsDialog({
  open,
  onOpenChange,
  statuses,
  teamMembers,
  priorities,
  taskTypes,
  project,
  onChanged,
}: SettingsDialogProps) {
  const [orderedStatuses, setOrderedStatuses] = useState(statuses);
  const [activeTab, setActiveTab] = useState("status");
  const [newStatusName, setNewStatusName] = useState("");
  const [newStatusColor, setNewStatusColor] = useState<string>(COLOR_OPTIONS[3]);
  const [memberForm, setMemberForm] = useState({
    name: "",
    nickname: "",
    email: "",
    employeeId: "",
    role: "member" as MemberRole,
    color: COLOR_OPTIONS[2] as string,
  });
  const [newTypeName, setNewTypeName] = useState("");
  const [newTypeColor, setNewTypeColor] = useState<string>(COLOR_OPTIONS[3]);
  const [addingStatus, setAddingStatus] = useState(false);
  const [editingStatusId, setEditingStatusId] = useState<string | null>(null);
  const [savingStatusId, setSavingStatusId] = useState<string | null>(null);
  const [addingMember, setAddingMember] = useState(false);
  const [addingType, setAddingType] = useState(false);
  const [deletingStatusId, setDeletingStatusId] = useState<string | null>(null);
  const [deletingMemberId, setDeletingMemberId] = useState<string | null>(null);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [memberFormOpen, setMemberFormOpen] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");
  const [memberRoleFilter, setMemberRoleFilter] = useState<"" | MemberRole>("");
  const [savingMemberId, setSavingMemberId] = useState<string | null>(null);
  const [deletingTypeId, setDeletingTypeId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const [wipInProgress, setWipInProgress] = useState("");
  const [wipModify, setWipModify] = useState("");
  const [wipHold, setWipHold] = useState("");
  const [savingWip, setSavingWip] = useState(false);
  const [projectTheme, setProjectTheme] = useState(DEFAULT_THEME_ID);
  const [savingTheme, setSavingTheme] = useState(false);
  const [newPriorityLabel, setNewPriorityLabel] = useState("");
  const [newPriorityColor, setNewPriorityColor] = useState("#64748b");
  const [addingPriority, setAddingPriority] = useState(false);
  const [deletingPriorityId, setDeletingPriorityId] = useState<string | null>(
    null,
  );
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 3200);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  useEffect(() => {
    setOrderedStatuses(statuses);
  }, [statuses]);

  useEffect(() => {
    if (!open) {
      setEditingMemberId(null);
      setMemberFormOpen(false);
      setMemberSearch("");
      setMemberRoleFilter("");
      setMemberForm({
        name: "",
        nickname: "",
        email: "",
        employeeId: "",
        role: "member",
        color: COLOR_OPTIONS[2],
      });
      setEditingStatusId(null);
      setNewStatusName("");
      setNewStatusColor(COLOR_OPTIONS[3]);
      setActiveTab("status");
      return;
    }

    const limits = project?.wipLimits ?? {};
    setWipInProgress(
      limits["In Progress"] ? String(limits["In Progress"]) : "",
    );
    setWipModify(
      limits[MODIFY_STATUS_NAME] ? String(limits[MODIFY_STATUS_NAME]) : "",
    );
    setWipHold(
      limits[HOLD_STATUS_NAME] ? String(limits[HOLD_STATUS_NAME]) : "",
    );
    setProjectTheme(project?.theme || DEFAULT_THEME_ID);
  }, [open, project]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  const isEditingMember = Boolean(editingMemberId);
  const isEditingStatus = Boolean(editingStatusId);
  const statusBusy = addingStatus || savingStatusId !== null;
  const editingStatus = orderedStatuses.find(
    (status) => status.id === editingStatusId,
  );
  const statusNameError = newStatusName.trim()
    ? getReservedStatusNameError(newStatusName, editingStatus?.name)
    : null;

  function resetStatusForm() {
    setEditingStatusId(null);
    setNewStatusName("");
    setNewStatusColor(COLOR_OPTIONS[3]);
  }

  function startEditStatus(status: Status) {
    if (isDefaultStatusName(status.name)) return;
    setEditingStatusId(status.id);
    setNewStatusName(status.name);
    setNewStatusColor(status.color);
  }

  async function submitStatus() {
    const name = newStatusName.trim();
    const color = normalizeHex(newStatusColor);
    if (!name || !color || statusNameError) return;

    if (editingStatusId) {
      const existing = orderedStatuses.find((item) => item.id === editingStatusId);
      if (!existing || isDefaultStatusName(existing.name)) return;

      setSavingStatusId(editingStatusId);
      const response = await fetch(`/api/statuses/${editingStatusId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, color }),
      });
      setSavingStatusId(null);
      if (response.ok) {
        resetStatusForm();
        onChanged();
      }
      return;
    }

    setAddingStatus(true);
    await fetch("/api/statuses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, color }),
    });
    setAddingStatus(false);
    resetStatusForm();
    onChanged();
  }

  async function deleteStatus(status: Status) {
    if (isDefaultStatusName(status.name)) return;
    if (orderedStatuses.length <= 1) return;

    const fallback = orderedStatuses.find((item) => item.id !== status.id);
    if (!fallback) return;

    setDeletingStatusId(status.id);
    const response = await fetch(`/api/statuses/${status.id}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ moveToStatusId: fallback.id }),
    });
    setDeletingStatusId(null);

    if (response.ok) {
      if (editingStatusId === status.id) {
        resetStatusForm();
      }
      onChanged();
    }
  }

  async function persistStatusOrder(previous: Status[], next: Status[]) {
    const previousOrder = new Map(
      previous.map((status) => [status.id, status.sortOrder]),
    );
    setReordering(true);
    await Promise.all(
      next.map((status, index) =>
        previousOrder.get(status.id) === index
          ? Promise.resolve()
          : fetch(`/api/statuses/${status.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ sortOrder: index }),
            }),
      ),
    );
    setReordering(false);
    onChanged();
  }

  async function handleStatusDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = orderedStatuses.findIndex((item) => item.id === active.id);
    const newIndex = orderedStatuses.findIndex((item) => item.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;

    const previous = orderedStatuses;
    const next = arrayMove(previous, oldIndex, newIndex).map(
      (status, index) => ({
        ...status,
        sortOrder: index,
      }),
    );
    setOrderedStatuses(next);
    await persistStatusOrder(previous, next);
  }

  function resetMemberForm() {
    setEditingMemberId(null);
    setMemberFormOpen(false);
    setMemberForm({
      name: "",
      nickname: "",
      email: "",
      employeeId: "",
      role: "member",
      color: COLOR_OPTIONS[teamMembers.length % COLOR_OPTIONS.length],
    });
  }

  function startCreateMember() {
    setEditingMemberId(null);
    setMemberForm({
      name: "",
      nickname: "",
      email: "",
      employeeId: "",
      role: "member",
      color: COLOR_OPTIONS[teamMembers.length % COLOR_OPTIONS.length],
    });
    setMemberFormOpen(true);
  }

  function startEditMember(member: TeamMember) {
    setEditingMemberId(member.id);
    setMemberForm({
      name: member.name ?? "",
      nickname: member.nickname,
      email: member.email ?? "",
      employeeId: member.employeeId ?? "",
      role: parseMemberRole(member.role),
      color: member.color,
    });
    setMemberFormOpen(true);
  }

  async function submitMember() {
    const nickname = memberForm.nickname.trim();
    const color = normalizeHex(memberForm.color);
    if (!nickname || !color) return;

    const payload = {
      name: memberForm.name.trim(),
      nickname,
      email: memberForm.email.trim(),
      employeeId: memberForm.employeeId.trim(),
      role: memberForm.role,
      color,
    };

    if (editingMemberId) {
      setSavingMemberId(editingMemberId);
      const response = await fetch(`/api/team-members/${editingMemberId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      setSavingMemberId(null);
      if (response.ok) {
        resetMemberForm();
        setFeedback({ tone: "success", text: `อัปเดตข้อมูล ${nickname} แล้ว` });
        onChanged();
      } else {
        const data = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        setFeedback({
          tone: "error",
          text: data?.error ?? "บันทึกข้อมูลสมาชิกไม่สำเร็จ",
        });
      }
      return;
    }

    setAddingMember(true);
    const response = await fetch("/api/team-members", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    setAddingMember(false);
    if (response.ok) {
      resetMemberForm();
      setFeedback({ tone: "success", text: `เพิ่มสมาชิก ${nickname} แล้ว` });
      onChanged();
    } else {
      const data = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      setFeedback({
        tone: "error",
        text: data?.error ?? "เพิ่มสมาชิกไม่สำเร็จ",
      });
    }
  }

  async function deleteMember(member: TeamMember) {
    setDeletingMemberId(member.id);
    const response = await fetch(`/api/team-members/${member.id}`, {
      method: "DELETE",
    });
    setDeletingMemberId(null);
    if (editingMemberId === member.id) {
      resetMemberForm();
    }
    if (response.ok) {
      setFeedback({ tone: "success", text: `ลบ ${member.nickname} แล้ว` });
      onChanged();
    } else {
      const data = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      setFeedback({ tone: "error", text: data?.error ?? "ลบสมาชิกไม่สำเร็จ" });
    }
  }

  async function addType() {
    if (!newTypeName.trim()) return;
    const color = normalizeHex(newTypeColor);
    if (!color) return;
    setAddingType(true);
    await fetch("/api/task-types", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newTypeName.trim(),
        color,
      }),
    });
    setNewTypeName("");
    setAddingType(false);
    onChanged();
  }

  async function deleteType(type: TaskTypeOption) {
    if (taskTypes.length <= 1) return;
    setDeletingTypeId(type.id);
    const response = await fetch(`/api/task-types/${type.id}`, {
      method: "DELETE",
    });
    setDeletingTypeId(null);
    if (!response.ok) {
      const data = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      setFeedback({
        tone: "error",
        text: data?.error ?? "ลบตำแหน่ง / หน้าที่ไม่สำเร็จ",
      });
      return;
    }
    setFeedback({ tone: "success", text: `ลบ "${type.name}" แล้ว` });
    onChanged();
  }

  async function addPriority() {
    const color = normalizeHex(newPriorityColor);
    const label = newPriorityLabel.trim();
    if (!label || !color || addingPriority) return;
    setAddingPriority(true);
    try {
      const response = await fetch("/api/priorities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label, color }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        setFeedback({
          tone: "error",
          text: data?.error ?? "เพิ่ม Priority ไม่สำเร็จ",
        });
        return;
      }
      setNewPriorityLabel("");
      setFeedback({ tone: "success", text: `เพิ่ม Priority "${label}" แล้ว` });
      onChanged();
    } finally {
      setAddingPriority(false);
    }
  }

  async function deletePriority(priority: Priority) {
    if (priorities.length <= 1 || deletingPriorityId) return;
    setDeletingPriorityId(priority.id);
    try {
      const response = await fetch(`/api/priorities/${priority.id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        setFeedback({
          tone: "error",
          text: data?.error ?? "ลบ Priority ไม่สำเร็จ",
        });
        return;
      }
      setFeedback({
        tone: "success",
        text: `ลบ Priority "${priority.label}" แล้ว`,
      });
      onChanged();
    } finally {
      setDeletingPriorityId(null);
    }
  }

  const memberBusy = addingMember || savingMemberId !== null;

  function buildWipLimits() {
    const limits: Record<string, number> = {};
    const inProgress = Number(wipInProgress);
    const modify = Number(wipModify);
    const hold = Number(wipHold);
    if (Number.isFinite(inProgress) && inProgress > 0) {
      limits["In Progress"] = Math.floor(inProgress);
    }
    if (Number.isFinite(modify) && modify > 0) {
      limits[MODIFY_STATUS_NAME] = Math.floor(modify);
    }
    if (Number.isFinite(hold) && hold > 0) {
      limits[HOLD_STATUS_NAME] = Math.floor(hold);
    }
    return limits;
  }

  async function saveWipLimits() {
    if (!project || savingWip) return;
    setSavingWip(true);
    try {
      const response = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wipLimits: buildWipLimits() }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        setFeedback({
          tone: "error",
          text: data?.error ?? "บันทึก WIP ไม่สำเร็จ",
        });
        return;
      }
      setFeedback({ tone: "success", text: "บันทึก WIP limit แล้ว" });
      onChanged();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("fwf-projects-changed"));
      }
    } finally {
      setSavingWip(false);
    }
  }

  async function saveProjectTheme(themeId: string) {
    if (!project || savingTheme) return;
    setProjectTheme(themeId);
    setSavingTheme(true);
    try {
      const response = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          theme: themeId,
          color: themeAccentColor(themeId),
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        setFeedback({
          tone: "error",
          text: data?.error ?? "บันทึกธีมโปรเจกต์ไม่สำเร็จ",
        });
        setProjectTheme(project.theme || DEFAULT_THEME_ID);
        return;
      }
      setFeedback({ tone: "success", text: "อัปเดตธีมโปรเจกต์แล้ว" });
      onChanged();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("fwf-projects-changed"));
      }
    } finally {
      setSavingTheme(false);
    }
  }

  const navTabs: Array<{
    value: string;
    label: string;
    icon: typeof Layers;
    count?: number;
  }> = [
    { value: "status", label: "สถานะ", icon: Layers, count: orderedStatuses.length },
    { value: "team", label: "ทีม", icon: Users, count: teamMembers.length },
    {
      value: "type",
      label: "ตำแหน่ง / หน้าที่",
      icon: Tags,
      count: taskTypes.length,
    },
    { value: "priority", label: "Priority", icon: Flag, count: priorities.length },
    { value: "themes", label: "ธีมสี", icon: Palette },
    { value: "wip", label: "WIP Limit", icon: Gauge },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(92dvh,760px)] max-w-4xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="mb-0 shrink-0 border-b border-slate-100 px-4 py-3.5 pr-12 sm:px-6 sm:py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
              <Settings2 className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <DialogTitle>ตั้งค่าระบบและโปรเจกต์</DialogTitle>
              <DialogDescription className="truncate">
                {project
                  ? `โปรเจกต์ ${project.name} — ธีมสีและ WIP Limit แยกตามโปรเจกต์นี้`
                  : "จัดการสถานะ ทีม ตำแหน่ง / หน้าที่ Priority ธีมสี และ WIP Limit"}
              </DialogDescription>
            </div>
          </div>
          {feedback ? (
            <div
              className={cn(
                "mt-2.5 rounded-xl border px-3 py-1.5 text-xs font-medium",
                feedback.tone === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-red-200 bg-red-50 text-red-700",
              )}
            >
              {feedback.text}
            </div>
          ) : null}
        </DialogHeader>

        <Tabs
          value={activeTab}
          onValueChange={(value) => {
            setActiveTab(value);
            setFeedback(null);
            if (value !== "team") resetMemberForm();
            if (value !== "status") resetStatusForm();
          }}
          className="flex min-h-0 flex-1 flex-col md:flex-row"
        >
          <div className="shrink-0 overflow-x-auto border-b border-slate-100 bg-slate-50/70 px-3 py-2 md:w-52 md:overflow-x-visible md:overflow-y-auto md:border-r md:border-b-0 md:p-3">
            <TabsList indicator={false} className="inline-flex h-auto w-max gap-1 bg-transparent p-0 md:flex md:w-full md:flex-col md:items-stretch md:gap-1">
              {navTabs.map((item) => {
                const Icon = item.icon;
                return (
                  <TabsTrigger
                    key={item.value}
                    value={item.value}
                    className="inline-flex items-center justify-start gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-white/80 hover:text-slate-900 data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm md:w-full md:text-sm"
                  >
                    <Icon className="h-4 w-4 shrink-0 opacity-75" />
                    <span className="truncate">{item.label}</span>
                    {typeof item.count === "number" ? (
                      <span className="ml-auto hidden rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-500 md:inline-block">
                        {item.count}
                      </span>
                    ) : null}
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </div>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">

          <TabsContent
            value="status"
            className="mt-0 min-h-0 flex-1 flex-col data-[state=active]:flex"
          >
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-6">
              <p className="text-xs text-slate-500">
                สถานะเริ่มต้นแก้และลบไม่ได้ — สถานะที่เพิ่มเองแก้ชื่อกับสีได้
                ลากไอคอน{" "}
                <GripVertical className="inline h-3.5 w-3.5 align-text-bottom" />{" "}
                เพื่อเรียงลำดับ
                {reordering ? " — กำลังบันทึก..." : null}
              </p>
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleStatusDragEnd}
              >
                <SortableContext
                  items={orderedStatuses.map((status) => status.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="space-y-2">
                    {orderedStatuses.map((status) => (
                      <SortableStatusRow
                        key={status.id}
                        status={status}
                        deleting={deletingStatusId === status.id}
                        editing={editingStatusId === status.id}
                        busy={statusBusy}
                        onDelete={() => deleteStatus(status)}
                        onEdit={() => startEditStatus(status)}
                      />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            </div>
            <div className="shrink-0 border-t border-slate-100 bg-slate-50/80 px-4 py-4 sm:px-6">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-sm font-medium text-slate-800">
                  {isEditingStatus ? "แก้ไขสถานะ" : "เพิ่มสถานะใหม่"}
                </p>
                {isEditingStatus ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={resetStatusForm}
                    disabled={statusBusy}
                  >
                    <X className="h-4 w-4" />
                    ยกเลิก
                  </Button>
                ) : null}
              </div>
              <div className="space-y-3">
                <Input
                  className="w-full bg-white"
                  placeholder="ชื่อสถานะ"
                  value={newStatusName}
                  onChange={(event) => setNewStatusName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void submitStatus();
                    }
                    if (event.key === "Escape" && isEditingStatus) {
                      resetStatusForm();
                    }
                  }}
                />
                {statusNameError ? (
                  <p className="text-xs text-red-600">{statusNameError}</p>
                ) : null}
                <ColorTray
                  label="สีสถานะ"
                  value={newStatusColor}
                  onChange={(color) => setNewStatusColor(color)}
                  options={COLOR_OPTIONS}
                />
                <Button
                  type="button"
                  onClick={submitStatus}
                  disabled={
                    statusBusy ||
                    Boolean(statusNameError) ||
                    !newStatusName.trim() ||
                    !normalizeHex(newStatusColor)
                  }
                >
                  <LoadingButtonContent
                    loading={statusBusy}
                    loadingText={
                      isEditingStatus ? "กำลังบันทึก..." : "กำลังเพิ่ม..."
                    }
                  >
                    {isEditingStatus ? (
                      <>
                        <Check className="h-4 w-4" />
                        บันทึก
                      </>
                    ) : (
                      <>
                        <Plus className="h-4 w-4" />
                        เพิ่ม
                      </>
                    )}
                  </LoadingButtonContent>
                </Button>
              </div>
            </div>
          </TabsContent>

          <TabsContent
            value="team"
            className="mt-0 min-h-0 flex-1 flex-col data-[state=active]:flex"
          >
            {memberFormOpen ? (
              <>
                <div className="shrink-0 border-b border-slate-100 px-4 py-3 sm:px-6">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={resetMemberForm}
                      disabled={memberBusy}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      กลับไปรายชื่อทีม
                    </button>
                    <span className="text-xs font-medium text-slate-400">
                      {isEditingMember ? "โหมดแก้ไข" : "สมาชิกใหม่"}
                    </span>
                  </div>
                </div>

                <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-6">
                  {/* Live preview */}
                  <div className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                    <span
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white shadow-sm transition-colors"
                      style={{
                        backgroundColor:
                          normalizeHex(memberForm.color) || COLOR_OPTIONS[2],
                      }}
                    >
                      {memberInitials(memberForm.nickname || "?")}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {memberForm.nickname.trim() || "ชื่อเล่นสมาชิก"}
                        </p>
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1",
                            ROLE_BADGE_CLASS[memberForm.role],
                          )}
                        >
                          {ROLE_LABELS[memberForm.role]}
                        </span>
                        {memberForm.employeeId.trim() ? (
                          <span className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-600 ring-1 ring-slate-200/80">
                            {memberForm.employeeId.trim()}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {[memberForm.name.trim(), memberForm.email.trim()]
                          .filter(Boolean)
                          .join(" · ") || "ชื่อเล่นจะใช้แสดงตอน assign task"}
                      </p>
                    </div>
                  </div>

                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <Field id="member-nickname" label="ชื่อเล่น *">
                      <Input
                        id="member-nickname"
                        className="h-9 bg-white"
                        placeholder="เช่น Gun"
                        autoFocus
                        value={memberForm.nickname}
                        onChange={(event) =>
                          setMemberForm((current) => ({
                            ...current,
                            nickname: event.target.value,
                          }))
                        }
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            void submitMember();
                          }
                          if (event.key === "Escape") {
                            resetMemberForm();
                          }
                        }}
                      />
                    </Field>
                    <Field id="member-employee" label="เลขพนักงาน">
                      <Input
                        id="member-employee"
                        className="h-9 bg-white"
                        placeholder="เช่น 65357 (ใช้ตอนเข้าสู่ระบบ)"
                        value={memberForm.employeeId}
                        onChange={(event) =>
                          setMemberForm((current) => ({
                            ...current,
                            employeeId: event.target.value,
                          }))
                        }
                      />
                    </Field>
                    <Field id="member-name" label="ชื่อ-นามสกุล">
                      <Input
                        id="member-name"
                        className="h-9 bg-white"
                        placeholder="ชื่อเต็ม (ไม่บังคับ)"
                        value={memberForm.name}
                        onChange={(event) =>
                          setMemberForm((current) => ({
                            ...current,
                            name: event.target.value,
                          }))
                        }
                      />
                    </Field>
                    <Field id="member-email" label="อีเมล">
                      <Input
                        id="member-email"
                        type="email"
                        className="h-9 bg-white"
                        placeholder="name@example.com"
                        value={memberForm.email}
                        onChange={(event) =>
                          setMemberForm((current) => ({
                            ...current,
                            email: event.target.value,
                          }))
                        }
                      />
                    </Field>
                  </div>

                  <div className="space-y-1.5">
                    <Field id="member-role" label="Role / สิทธิ (แบบ Jira)">
                      <Select
                        id="member-role"
                        className="h-9 w-full rounded-xl"
                        value={memberForm.role}
                        onChange={(event) =>
                          setMemberForm((current) => ({
                            ...current,
                            role: parseMemberRole(event.target.value),
                          }))
                        }
                      >
                        {MEMBER_ROLES.map((role) => (
                          <option key={role} value={role}>
                            {ROLE_LABELS[role]}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <p className="text-xs text-slate-500">
                      {ROLE_DESCRIPTIONS[memberForm.role]}
                    </p>
                  </div>

                  <ColorTray
                    label="สีอวาตาร์"
                    value={memberForm.color}
                    onChange={(color) =>
                      setMemberForm((current) => ({ ...current, color }))
                    }
                    options={COLOR_OPTIONS}
                  />
                </div>

                <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-3 sm:px-6">
                  <Button
                    type="button"
                    variant="outline"
                    className="rounded-xl"
                    onClick={resetMemberForm}
                    disabled={memberBusy}
                  >
                    ยกเลิก
                  </Button>
                  <Button
                    type="button"
                    className="rounded-xl"
                    onClick={submitMember}
                    disabled={
                      memberBusy ||
                      !memberForm.nickname.trim() ||
                      !normalizeHex(memberForm.color)
                    }
                  >
                    <LoadingButtonContent
                      loading={memberBusy}
                      loadingText={
                        isEditingMember ? "กำลังบันทึก..." : "กำลังเพิ่ม..."
                      }
                    >
                      {isEditingMember ? (
                        <>
                          <Check className="h-4 w-4" />
                          บันทึกการแก้ไข
                        </>
                      ) : (
                        <>
                          <Plus className="h-4 w-4" />
                          เพิ่มสมาชิก
                        </>
                      )}
                    </LoadingButtonContent>
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className="shrink-0 border-b border-slate-100 px-4 py-3 sm:px-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative min-w-0 flex-1 sm:min-w-[12rem]">
                      <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <Input
                        className="h-9 rounded-xl border-slate-200 bg-slate-50/70 py-0 pl-8 text-sm focus:bg-white"
                        placeholder="ค้นหาชื่อเล่น, ชื่อ, เลขพนักงาน..."
                        value={memberSearch}
                        onChange={(event) => setMemberSearch(event.target.value)}
                      />
                    </div>
                    <Select
                      aria-label="กรองตาม Role"
                      className="h-9 w-36 shrink-0 rounded-xl text-xs font-medium text-slate-700"
                      value={memberRoleFilter}
                      onChange={(event) =>
                        setMemberRoleFilter(
                          event.target.value as "" | MemberRole,
                        )
                      }
                    >
                      <option value="">ทุก Role</option>
                      {MEMBER_ROLES.map((role) => (
                        <option key={role} value={role}>
                          {ROLE_LABELS[role]}
                        </option>
                      ))}
                    </Select>
                    <Button
                      type="button"
                      size="sm"
                      className="h-9 rounded-xl px-3"
                      onClick={startCreateMember}
                    >
                      <Plus className="h-4 w-4" />
                      เพิ่มสมาชิก
                    </Button>
                  </div>
                </div>

                <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3.5 sm:px-6">
                  {(() => {
                    const q = memberSearch.trim().toLowerCase();
                    const visibleMembers = teamMembers.filter((member) => {
                      if (
                        memberRoleFilter &&
                        parseMemberRole(member.role) !== memberRoleFilter
                      ) {
                        return false;
                      }
                      if (!q) return true;
                      return (
                        member.nickname.toLowerCase().includes(q) ||
                        (member.name ?? "").toLowerCase().includes(q) ||
                        (member.employeeId ?? "").toLowerCase().includes(q) ||
                        (member.email ?? "").toLowerCase().includes(q)
                      );
                    });

                    if (teamMembers.length === 0) {
                      return (
                        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-12 text-center">
                          <UserRound className="mb-2 h-8 w-8 text-slate-300" />
                          <p className="text-sm font-medium text-slate-700">
                            ยังไม่มีสมาชิกทีม
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            เพิ่มสมาชิกพร้อมเลขพนักงานเพื่อเข้าสู่ระบบและ assign task
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            className="mt-4 rounded-xl"
                            onClick={startCreateMember}
                          >
                            <Plus className="h-4 w-4" />
                            เพิ่มสมาชิกคนแรก
                          </Button>
                        </div>
                      );
                    }

                    if (visibleMembers.length === 0) {
                      return (
                        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-10 text-center">
                          <p className="text-sm font-medium text-slate-600">
                            ไม่พบสมาชิกที่ตรงกับคำค้นหา
                          </p>
                        </div>
                      );
                    }

                    return visibleMembers.map((member) => {
                      const role = parseMemberRole(member.role);
                      const details = [member.name, member.email]
                        .map((value) => value?.trim())
                        .filter(Boolean)
                        .join(" · ");

                      return (
                        <div
                          key={member.id}
                          className="group flex items-center justify-between gap-3 rounded-xl border border-slate-200/85 bg-white px-3 py-2.5 transition hover:border-slate-300 hover:bg-slate-50/50"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white shadow-sm"
                              style={{ backgroundColor: member.color }}
                            >
                              {memberInitials(member.nickname)}
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="truncate text-sm font-semibold text-slate-900">
                                  {member.nickname}
                                </p>
                                <span
                                  className={cn(
                                    "rounded-full px-2 py-0.5 text-caption font-semibold ring-1",
                                    ROLE_BADGE_CLASS[role],
                                  )}
                                >
                                  {ROLE_LABELS[role]}
                                </span>
                                {member.employeeId?.trim() ? (
                                  <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-600">
                                    {member.employeeId.trim()}
                                  </span>
                                ) : null}
                              </div>
                              {details ? (
                                <p className="mt-0.5 truncate text-xs text-slate-500">
                                  {details}
                                </p>
                              ) : null}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-0.5">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-8 w-8 rounded-lg p-0 text-slate-500 hover:bg-white hover:text-slate-900"
                              onClick={() => startEditMember(member)}
                              disabled={
                                deletingMemberId === member.id || memberBusy
                              }
                              title={`แก้ไข ${member.nickname}`}
                              aria-label={`แก้ไข ${member.nickname}`}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-8 w-8 rounded-lg p-0 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              disabled={deletingMemberId === member.id}
                              onClick={() => deleteMember(member)}
                              title={`ลบ ${member.nickname}`}
                              aria-label={`ลบ ${member.nickname}`}
                            >
                              <LoadingButtonContent
                                loading={deletingMemberId === member.id}
                                loadingText=""
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </LoadingButtonContent>
                            </Button>
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              </>
            )}
          </TabsContent>

          <TabsContent
            value="type"
            className="mt-0 min-h-0 flex-1 flex-col data-[state=active]:flex"
          >
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-4 sm:px-6">
              {taskTypes.length === 0 ? (
                <p className="rounded-xl bg-slate-50 px-3 py-8 text-center text-sm text-slate-500">
                  ยังไม่มีตำแหน่ง / หน้าที่ — เพิ่มเพื่อเลือกในฟอร์ม task ได้
                </p>
              ) : (
                taskTypes.map((type) => (
                  <div
                    key={type.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2.5"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="h-3.5 w-3.5 rounded-full"
                        style={{ backgroundColor: type.color }}
                      />
                      <span className="text-sm font-medium text-slate-800">
                        {type.name}
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={
                        deletingTypeId === type.id || taskTypes.length <= 1
                      }
                      onClick={() => deleteType(type)}
                    >
                      <LoadingButtonContent
                        loading={deletingTypeId === type.id}
                        loadingText=""
                      >
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </LoadingButtonContent>
                    </Button>
                  </div>
                ))
              )}
            </div>
            <div className="shrink-0 border-t border-slate-100 bg-slate-50/80 px-4 py-4 sm:px-6">
              <p className="mb-2 text-sm font-medium text-slate-800">
                เพิ่มตำแหน่ง / หน้าที่
              </p>
              <div className="space-y-3">
                <Input
                  className="w-full bg-white"
                  placeholder="เช่น Back End, Front End, QA, UX/UI, BA"
                  value={newTypeName}
                  onChange={(event) => setNewTypeName(event.target.value)}
                />
                <ColorTray
                  label="สีตำแหน่ง / หน้าที่"
                  value={newTypeColor}
                  onChange={(color) => setNewTypeColor(color)}
                  options={COLOR_OPTIONS}
                />
                <Button
                  type="button"
                  onClick={addType}
                  disabled={
                    addingType ||
                    !newTypeName.trim() ||
                    !normalizeHex(newTypeColor)
                  }
                >
                  <LoadingButtonContent
                    loading={addingType}
                    loadingText="กำลังเพิ่ม..."
                  >
                    <Plus className="h-4 w-4" />
                    เพิ่ม
                  </LoadingButtonContent>
                </Button>
              </div>
            </div>
          </TabsContent>

          <TabsContent
            value="priority"
            className="mt-0 min-h-0 flex-1 flex-col data-[state=active]:flex"
          >
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-4 sm:px-6">
              {priorities.length === 0 ? (
                <p className="rounded-xl bg-slate-50 px-3 py-8 text-center text-sm text-slate-500">
                  ยังไม่มี Priority — เพิ่มเพื่อเลือกในฟอร์ม task ได้
                </p>
              ) : (
                priorities.map((priority) => (
                  <div
                    key={priority.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2.5"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className="h-3.5 w-3.5 rounded-full"
                        style={{ backgroundColor: priority.color }}
                      />
                      <span className="text-sm font-medium text-slate-800">
                        {priority.label}
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={
                        deletingPriorityId === priority.id ||
                        priorities.length <= 1
                      }
                      onClick={() => void deletePriority(priority)}
                      title={`ลบ ${priority.label}`}
                      aria-label={`ลบ ${priority.label}`}
                    >
                      <LoadingButtonContent
                        loading={deletingPriorityId === priority.id}
                        loadingText=""
                      >
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </LoadingButtonContent>
                    </Button>
                  </div>
                ))
              )}
            </div>
            <div className="shrink-0 border-t border-slate-100 bg-slate-50/80 px-4 py-4 sm:px-6">
              <p className="mb-2 text-sm font-medium text-slate-800">
                เพิ่ม Priority
              </p>
              <div className="space-y-3">
                <Input
                  className="w-full bg-white"
                  placeholder="เช่น P3, Urgent, Low"
                  value={newPriorityLabel}
                  onChange={(event) => setNewPriorityLabel(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void addPriority();
                    }
                  }}
                />
                <ColorTray
                  label="สี Priority"
                  value={newPriorityColor}
                  onChange={(color) => setNewPriorityColor(color)}
                  options={COLOR_OPTIONS}
                />
                <Button
                  type="button"
                  onClick={() => void addPriority()}
                  disabled={
                    addingPriority ||
                    !newPriorityLabel.trim() ||
                    !normalizeHex(newPriorityColor)
                  }
                >
                  <LoadingButtonContent
                    loading={addingPriority}
                    loadingText="กำลังเพิ่ม..."
                  >
                    <Plus className="h-4 w-4" />
                    เพิ่ม
                  </LoadingButtonContent>
                </Button>
              </div>
            </div>
          </TabsContent>

          <TabsContent
            value="themes"
            className="mt-0 min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 data-[state=active]:block"
          >
            {activeTab === "themes" ? (
              <div className="space-y-6">
                {project ? (
                  <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-4">
                    <div>
                      <p className="text-sm font-medium text-slate-800">
                        ธีมของโปรเจกต์ · {project.name}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        เลือกแล้วจะใช้ทันทีในหน้า tasks / timeline / history
                        ของโปรเจกต์นี้
                      </p>
                    </div>
                    <ProjectThemeField
                      value={projectTheme}
                      onChange={(themeId) => void saveProjectTheme(themeId)}
                    />
                    {savingTheme ? (
                      <p className="text-xs text-slate-500">กำลังบันทึกธีม...</p>
                    ) : null}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center">
                    <p className="text-sm font-medium text-slate-700">
                      ยังไม่ได้เลือกโปรเจกต์
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      เปิด Settings จากโปรเจกต์เพื่อเลือกธีมของโปรเจกต์นั้น
                    </p>
                  </div>
                )}
                <div>
                  <p className="mb-3 text-sm font-medium text-slate-800">
                    คลังธีมสี (ใช้ร่วมทั้งระบบ)
                  </p>
                  <ThemeManager key="theme-manager" />
                </div>
              </div>
            ) : null}
          </TabsContent>

          <TabsContent
            value="wip"
            className="mt-0 min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 data-[state=active]:block"
          >
            {!project ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-10 text-center">
                <p className="text-sm font-medium text-slate-700">
                  ยังไม่ได้เลือกโปรเจกต์
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  เปิด Settings จากหน้า tasks ของโปรเจกต์เพื่อตั้ง WIP limit
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <p className="text-sm font-medium text-slate-800">
                    WIP limit · {project.name}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    เว้นว่าง = ไม่จำกัด · ลากการ์ดบน Kanban เกิน limit จะถูกบล็อก
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <Label htmlFor="settings-wip-ip" className="text-xs text-slate-500">
                      In Progress
                    </Label>
                    <Input
                      id="settings-wip-ip"
                      type="number"
                      min={1}
                      placeholder="ไม่จำกัด"
                      value={wipInProgress}
                      onChange={(event) => setWipInProgress(event.target.value)}
                    />
                  </div>
                  <div>
                    <Label
                      htmlFor="settings-wip-modify"
                      className="text-xs text-slate-500"
                    >
                      {MODIFY_STATUS_NAME}
                    </Label>
                    <Input
                      id="settings-wip-modify"
                      type="number"
                      min={1}
                      placeholder="ไม่จำกัด"
                      value={wipModify}
                      onChange={(event) => setWipModify(event.target.value)}
                    />
                  </div>
                  <div>
                    <Label
                      htmlFor="settings-wip-hold"
                      className="text-xs text-slate-500"
                    >
                      {HOLD_STATUS_NAME}
                    </Label>
                    <Input
                      id="settings-wip-hold"
                      type="number"
                      min={1}
                      placeholder="ไม่จำกัด"
                      value={wipHold}
                      onChange={(event) => setWipHold(event.target.value)}
                    />
                  </div>
                </div>
                <Button
                  type="button"
                  onClick={() => void saveWipLimits()}
                  disabled={savingWip}
                >
                  <LoadingButtonContent
                    loading={savingWip}
                    loadingText="กำลังบันทึก..."
                  >
                    บันทึก WIP
                  </LoadingButtonContent>
                </Button>
              </div>
            )}
          </TabsContent>
          </div>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
