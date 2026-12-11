"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Settings,
  Plus,
  Search,
  ArrowLeft,
  Download,
  Bookmark,
  Trash2,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { ProjectSwitcher } from "@/components/project-switcher";
import { Button } from "@/components/ui/button";
import { SlidingIndicator } from "@/components/ui/sliding-indicator";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DateInput } from "@/components/ui/date-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Label, Select } from "@/components/ui/input";
import { TaskListView } from "@/components/task-list-view";
import { TaskKanbanView } from "@/components/task-kanban-view";
import { TaskCalendarView } from "@/components/task-calendar-view";
import { TaskDashboardBar } from "@/components/task-dashboard-bar";
import { PlanUatImportDialog } from "@/components/plan-uat-import-dialog";
import { TaskFormDialog } from "@/components/task-form-dialog";
import { ProjectFormDialog } from "@/components/project-form-dialog";
import { PostReleaseReasonDialog } from "@/components/post-release-reason-dialog";
import { SettingsDialog } from "@/components/settings-dialog";
import { LoadingCard, LoadingOverlay } from "@/components/ui/loading";
import { pageInsetX } from "@/components/page-layout";
import { fetchJsonArray } from "@/lib/fetch-json";
import { readCurrentMemberId, readMemberSession } from "@/lib/current-member";
import {
  HOLD_STATUS_NAME,
  MODIFY_STATUS_NAME,
} from "@/lib/default-statuses";
import {
  getPostReleaseReworkGateError,
  isPostReleaseFlowChange,
} from "@/lib/post-release-change";
import {
  canCreateOrEditTasks,
  canManageSettings,
  isOwnTask,
  statusChangeDeniedReason,
  type MemberRole,
} from "@/lib/roles";
import {
  sortTasks,
  TASK_SORT_OPTIONS,
  type TaskSortMode,
} from "@/lib/task-sort";
import type {
  Priority,
  Project,
  SavedFilter,
  Status,
  Task,
  TaskDateFilterField,
  TaskFilters,
  TaskOverdueFilter,
  TaskTypeOption,
  TeamMember,
  ViewMode,
} from "@/lib/types";
import { displayProjectDescription } from "@/lib/project-display";
import {
  readSelectedProjectId,
  writeSelectedProjectId,
} from "@/lib/selected-project";
import { cn, isTaskOverdue, taskMatchesDateFilter } from "@/lib/utils";

type FilterScope = "" | "postRelease" | "rework";

const views: { id: ViewMode; label: string }[] = [
  { id: "list", label: "รายการ" },
  { id: "kanban", label: "Kanban" },
  { id: "calendar", label: "ปฏิทิน" },
];

/** Scroll distance (px) over which the chrome shrinks from expanded → compact. */
const CHROME_SHRINK_DISTANCE = 96;
/** How quickly displayed progress catches the scroll target (0–1 per frame). */
const CHROME_SMOOTHING = 0.22;

const CHROME_PAD = {
  yExpanded: 0.75,
  yCompact: 0.5,
  gapExpanded: 0.75,
  gapCompact: 0.5,
  filterMtExpanded: 1,
  filterMtCompact: 0.5,
  filterPadExpanded: 0.875,
  filterPadCompact: 0.5,
  filterRadiusExpanded: 1,
  filterRadiusCompact: 0.75,
  filterRowMtExpanded: 0.5,
  filterRowMtCompact: 0,
  mainYExpanded: 1,
  mainYCompact: 0.625,
} as const;

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value));
}

function lerp(from: number, to: number, t: number) {
  return from + (to - from) * t;
}

function easeOutCubic(t: number) {
  return 1 - (1 - t) ** 3;
}

function rem(value: number) {
  return `${value}rem`;
}

export function TasksPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const projectFromUrl = searchParams.get("project");
  const taskFromUrl = searchParams.get("task");

  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [statuses, setStatuses] = useState<Status[]>([]);
  const [priorities, setPriorities] = useState<Priority[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [taskTypes, setTaskTypes] = useState<TaskTypeOption[]>([]);
  const [view, setView] = useState<ViewMode>("list");
  const [filters, setFilters] = useState<TaskFilters>({
    search: "",
    statusId: "",
    priorityId: "",
    assigneeId: "",
    taskType: "",
    date: "",
    dateField: "",
    overdue: "",
  });
  const [filterScope, setFilterScope] = useState<FilterScope>("");
  const [savedFilters, setSavedFilters] = useState<SavedFilter[]>([]);
  const [selectedSavedFilterId, setSelectedSavedFilterId] = useState("");
  const [saveFilterOpen, setSaveFilterOpen] = useState(false);
  const [saveFilterName, setSaveFilterName] = useState("");
  const [saveFilterSaving, setSaveFilterSaving] = useState(false);
  const [saveFilterError, setSaveFilterError] = useState<string | null>(null);
  const [deleteFilterConfirmOpen, setDeleteFilterConfirmOpen] = useState(false);
  const [deleteFilterDeleting, setDeleteFilterDeleting] = useState(false);
  const [sortMode, setSortMode] = useState<TaskSortMode>("default");
  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [projectDialogOpen, setProjectDialogOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sessionRole, setSessionRole] = useState<MemberRole>("member");
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  // Deep link: /tasks?project=<id>&task=<id> opens that task's dialog.
  const [initialTaskParam] = useState(taskFromUrl);
  const [pendingTaskId, setPendingTaskId] = useState<string | null>(
    taskFromUrl,
  );
  const [lastTaskParam, setLastTaskParam] = useState(taskFromUrl);
  const [focusCreateTrigger, setFocusCreateTrigger] = useState(0);
  const [createDefaultStatusId, setCreateDefaultStatusId] = useState<
    string | undefined
  >();
  const [loading, setLoading] = useState(true);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [planUatOpen, setPlanUatOpen] = useState(false);
  const [importMessage, setImportMessage] = useState<{
    text: string;
    tone: "success" | "error";
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [postReleaseStatusChange, setPostReleaseStatusChange] = useState<{
    taskId: string;
    statusId: string;
    taskName: string;
    fromStatusName: string;
    toStatusName: string;
  } | null>(null);
  const [postReleaseSaving, setPostReleaseSaving] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [shrinkProgress, setShrinkProgress] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const shrinkRafRef = useRef<number | null>(null);
  const shrinkTargetRef = useRef(0);
  const shrinkDisplayRef = useRef(0);
  const filtersOpenRef = useRef(filtersOpen);
  const reduceMotionRef = useRef(false);
  const pageRootRef = useRef<HTMLDivElement>(null);
  // The summary bar collapses as the list scrolls. Its full height depends on
  // how the status chips wrap, so measure it instead of guessing a max height.
  const [dashboardHeight, setDashboardHeight] = useState<number | null>(null);
  const dashboardObserverRef = useRef<ResizeObserver | null>(null);
  const measureDashboard = useCallback((node: HTMLDivElement | null) => {
    dashboardObserverRef.current?.disconnect();
    dashboardObserverRef.current = null;
    if (!node) return;
    const observer = new ResizeObserver(() =>
      setDashboardHeight(node.offsetHeight),
    );
    observer.observe(node);
    dashboardObserverRef.current = observer;
  }, []);

  useEffect(() => {
    filtersOpenRef.current = filtersOpen;
  }, [filtersOpen]);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      reduceMotionRef.current = media.matches;
      setReduceMotion(media.matches);
    };
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  const runChromeSmoothFrame = useCallback(() => {
    const target = filtersOpenRef.current ? 0 : shrinkTargetRef.current;
    const current = shrinkDisplayRef.current;
    const smoothing = reduceMotionRef.current ? 1 : CHROME_SMOOTHING;
    const next = current + (target - current) * smoothing;

    if (Math.abs(target - next) < 0.0015) {
      shrinkDisplayRef.current = target;
      setShrinkProgress(target);
      shrinkRafRef.current = null;
      return;
    }

    shrinkDisplayRef.current = next;
    setShrinkProgress(next);
    shrinkRafRef.current = window.requestAnimationFrame(runChromeSmoothFrame);
  }, []);

  const enqueueChromeSmooth = useCallback(() => {
    if (shrinkRafRef.current !== null) return;
    shrinkRafRef.current = window.requestAnimationFrame(runChromeSmoothFrame);
  }, [runChromeSmoothFrame]);

  const applyScrollOffset = useCallback(
    (scrollTop: number) => {
      if (scrollTop > 12 && filtersOpenRef.current) {
        filtersOpenRef.current = false;
        setFiltersOpen(false);
      }
      const next = clamp01(scrollTop / CHROME_SHRINK_DISTANCE);
      shrinkTargetRef.current = next;
      // Snap quickly in both directions so shrink/expand tracks scroll.
      if (Math.abs(next - shrinkDisplayRef.current) > 0.2) {
        shrinkDisplayRef.current = next;
        setShrinkProgress(next);
      }
      enqueueChromeSmooth();
    },
    [enqueueChromeSmooth],
  );

  const handleContentScrollOffset = applyScrollOffset;

  /**
   * The page itself never scrolls; only the task list does. Without this, the
   * wheel does nothing while the pointer is over the summary cards or filters.
   * Forward it to the list unless something under the pointer scrolls itself.
   */
  const forwardWheelToList = useCallback(
    (event: React.WheelEvent<HTMLDivElement>) => {
      if (view !== "list" || event.ctrlKey || event.deltaY === 0) return;
      const root = event.currentTarget;
      const list = root.querySelector<HTMLElement>("[data-task-list-scroll]");
      if (!list || list.contains(event.target as Node)) return;
      for (
        let el = event.target as HTMLElement | null;
        el && el !== root;
        el = el.parentElement
      ) {
        const overflowY = getComputedStyle(el).overflowY;
        if (
          (overflowY === "auto" || overflowY === "scroll") &&
          el.scrollHeight > el.clientHeight
        ) {
          return;
        }
      }
      const lineHeight = 16;
      const delta =
        event.deltaMode === 1
          ? event.deltaY * lineHeight
          : event.deltaMode === 2
            ? event.deltaY * list.clientHeight
            : event.deltaY;
      list.scrollBy({ top: delta });
    },
    [view],
  );

  useEffect(() => {
    enqueueChromeSmooth();
  }, [filtersOpen, enqueueChromeSmooth]);

  useEffect(() => {
    shrinkTargetRef.current = 0;
    shrinkDisplayRef.current = 0;
    setShrinkProgress(0);
  }, [view, selectedProjectId]);

  useEffect(() => {
    return () => {
      if (shrinkRafRef.current !== null) {
        window.cancelAnimationFrame(shrinkRafRef.current);
      }
    };
  }, []);

  const loadTasks = useCallback(async (projectId: string) => {
    if (!projectId) {
      setTasks([]);
      return;
    }

    setTasksLoading(true);

    try {
      const response = await fetch(`/api/tasks?projectId=${projectId}`);
      if (!response.ok) {
        setTasks([]);
        return;
      }
      const data = await response.json();
      setTasks(Array.isArray(data) ? data : []);
    } finally {
      setTasksLoading(false);
    }
  }, []);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const [
        projectsData,
        statusesData,
        prioritiesData,
        membersData,
        taskTypesData,
      ] = await Promise.all([
          fetchJsonArray<Project>("/api/projects"),
          fetchJsonArray<Status>("/api/statuses"),
          fetchJsonArray<Priority>("/api/priorities"),
          fetchJsonArray<TeamMember>("/api/team-members"),
          fetchJsonArray<TaskTypeOption>("/api/task-types"),
        ]);

      setProjects(projectsData);
      setStatuses(statusesData);
      setPriorities(prioritiesData);
      setTeamMembers(membersData);
      setTaskTypes(taskTypesData);
      return projectsData;
    } catch (err) {
      setProjects([]);
      setStatuses([]);
      setPriorities([]);
      setTeamMembers([]);
      setTaskTypes([]);
      setError(err instanceof Error ? err.message : "โหลดข้อมูลไม่สำเร็จ");
      return [] as Project[];
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const refreshRole = () => {
      setSessionRole(readMemberSession()?.role ?? "member");
    };
    refreshRole();
    window.addEventListener("fwf-current-member-changed", refreshRole);
    return () =>
      window.removeEventListener("fwf-current-member-changed", refreshRole);
  }, []);

  useEffect(() => {
    loadData().then((projectsData) => {
      if (projectsData.length === 0) {
        setSelectedProjectId("");
        return;
      }

      const storedId = readSelectedProjectId();
      const urlProjectExists = projectsData.some(
        (project) => project.id === projectFromUrl,
      );
      const storedExists = projectsData.some(
        (project) => project.id === storedId,
      );

      if (urlProjectExists && projectFromUrl) {
        setSelectedProjectId(projectFromUrl);
        writeSelectedProjectId(projectFromUrl);
        return;
      }

      if (storedExists) {
        setSelectedProjectId(storedId);
        return;
      }

      if (initialTaskParam) {
        // The task link decides the project once the task is looked up.
        setSelectedProjectId(projectsData[0].id);
        return;
      }

      router.replace("/projects");
    });
  }, [loadData, projectFromUrl, router, initialTaskParam]);

  const loadSavedFilters = useCallback(async (projectId: string) => {
    if (!projectId) {
      setSavedFilters([]);
      return;
    }
    try {
      const response = await fetch(
        `/api/saved-filters?projectId=${encodeURIComponent(projectId)}`,
      );
      if (!response.ok) {
        setSavedFilters([]);
        return;
      }
      setSavedFilters((await response.json()) as SavedFilter[]);
    } catch {
      setSavedFilters([]);
    }
  }, []);

  useEffect(() => {
    if (!selectedProjectId) return;
    writeSelectedProjectId(selectedProjectId);
    loadTasks(selectedProjectId);
    void loadSavedFilters(selectedProjectId);
  }, [selectedProjectId, loadTasks, loadSavedFilters]);

  const openTaskId = taskDialogOpen ? (editingTask?.id ?? null) : null;

  // A new ?task= value (e.g. a notification clicked while already on this page).
  if (taskFromUrl !== lastTaskParam) {
    setLastTaskParam(taskFromUrl);
    if (taskFromUrl && taskFromUrl !== openTaskId) {
      setPendingTaskId(taskFromUrl);
    }
  }

  // Keep the URL in step with the open project and task, so it can be shared.
  useEffect(() => {
    if (!selectedProjectId) return;
    const base = `/tasks?project=${encodeURIComponent(selectedProjectId)}`;
    router.replace(
      openTaskId ? `${base}&task=${encodeURIComponent(openTaskId)}` : base,
      { scroll: false },
    );
  }, [selectedProjectId, openTaskId, router]);

  // Open the linked task once tasks are loaded; switch project if it lives elsewhere.
  useEffect(() => {
    if (!pendingTaskId || tasksLoading || !selectedProjectId) return;
    let cancelled = false;
    const local = tasks.find((task) => task.id === pendingTaskId);
    const lookup: Promise<Task | null> = local
      ? Promise.resolve(local)
      : fetch(`/api/tasks/${encodeURIComponent(pendingTaskId)}`)
          .then((response) =>
            response.ok ? (response.json() as Promise<Task>) : null,
          )
          .catch(() => null);
    void lookup.then((target) => {
      if (cancelled) return;
      if (!target) {
        setPendingTaskId(null);
        setImportMessage({
          text: "ไม่พบ Task จากลิงก์นี้ อาจถูกลบไปแล้ว",
          tone: "error",
        });
        return;
      }
      if (target.projectId !== selectedProjectId) {
        setSelectedProjectId(target.projectId);
        return;
      }
      setPendingTaskId(null);
      setEditingTask(target);
      setCreateDefaultStatusId(undefined);
      setTaskDialogOpen(true);
    });
    return () => {
      cancelled = true;
    };
  }, [pendingTaskId, tasks, tasksLoading, selectedProjectId]);

  const selectedProject = useMemo(
    () => projects.find((project) => project.id === selectedProjectId),
    [projects, selectedProjectId],
  );

  const filteredTasks = useMemo(() => {
    const filtered = tasks.filter((task) => {
      if (
        filters.search &&
        !task.name.toLowerCase().includes(filters.search.toLowerCase())
      ) {
        return false;
      }
      if (filters.statusId && task.statusId !== filters.statusId) {
        return false;
      }
      if (filters.priorityId && task.priorityId !== filters.priorityId) {
        return false;
      }
      if (
        filters.assigneeId &&
        !(
          task.assignees?.some((member) => member.id === filters.assigneeId) ||
          task.assigneeId === filters.assigneeId
        )
      ) {
        return false;
      }
      if (
        filters.taskType &&
        !(
          task.taskTypes?.includes(filters.taskType) ||
          task.taskType === filters.taskType
        )
      ) {
        return false;
      }
      if (
        view === "list" &&
        !taskMatchesDateFilter(task, filters.date, filters.dateField)
      ) {
        return false;
      }
      if (filters.overdue === "overdue" && !isTaskOverdue(task)) {
        return false;
      }
      if (filterScope === "postRelease" && !task.hasPostReleaseChanges) {
        return false;
      }
      if (filterScope === "rework") {
        const name = task.status?.name ?? "";
        if (
          name !== MODIFY_STATUS_NAME &&
          name !== HOLD_STATUS_NAME
        ) {
          return false;
        }
      }
      return true;
    });

    return sortTasks(filtered, sortMode, statuses);
  }, [tasks, filters, filterScope, sortMode, statuses, view]);

  function applySavedFilter(saved: SavedFilter) {
    const next = saved.filters;
    setFilters({
      search: next.search ?? "",
      statusId: next.statusId ?? "",
      priorityId: next.priorityId ?? "",
      assigneeId: next.assigneeId ?? "",
      taskType: next.taskType ?? "",
      date: next.date ?? "",
      dateField: (next.dateField ?? "") as TaskDateFilterField,
      overdue: (next.overdue ?? "") as TaskOverdueFilter,
    });
    setFilterScope((next.scope as FilterScope) || "");
    setSelectedSavedFilterId(saved.id);
  }

  function openSaveFilterDialog() {
    if (!selectedProjectId) return;
    setSaveFilterName("");
    setSaveFilterError(null);
    setSaveFilterOpen(true);
  }

  async function handleSaveCurrentFilter(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedProjectId || saveFilterSaving) return;
    const trimmed = saveFilterName.trim();
    if (!trimmed) {
      setSaveFilterError("กรุณากรอกชื่อฟิลเตอร์");
      return;
    }
    setSaveFilterSaving(true);
    setSaveFilterError(null);
    try {
      const response = await fetch("/api/saved-filters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmed,
          projectId: selectedProjectId,
          filters: { ...filters, scope: filterScope },
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        setSaveFilterError(data?.error ?? "บันทึกฟิลเตอร์ไม่สำเร็จ");
        return;
      }
      const saved = (await response.json()) as SavedFilter;
      setSavedFilters((current) => [saved, ...current]);
      setSelectedSavedFilterId(saved.id);
      setSaveFilterOpen(false);
      setImportMessage({
        text: `บันทึกฟิลเตอร์ "${saved.name}" แล้ว`,
        tone: "success",
      });
    } finally {
      setSaveFilterSaving(false);
    }
  }

  async function handleDeleteSavedFilter() {
    if (!selectedSavedFilterId || deleteFilterDeleting) return;
    setDeleteFilterDeleting(true);
    try {
      const target = savedFilters.find((item) => item.id === selectedSavedFilterId);
      const response = await fetch(
        `/api/saved-filters/${selectedSavedFilterId}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        setImportMessage({ text: "ลบฟิลเตอร์ไม่สำเร็จ", tone: "error" });
        return;
      }
      setSavedFilters((current) =>
        current.filter((item) => item.id !== selectedSavedFilterId),
      );
      setSelectedSavedFilterId("");
      setDeleteFilterConfirmOpen(false);
      if (target) {
        setImportMessage({
          text: `ลบฟิลเตอร์ "${target.name}" แล้ว`,
          tone: "success",
        });
      }
    } finally {
      setDeleteFilterDeleting(false);
    }
  }

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.statusId) count++;
    if (filters.priorityId) count++;
    if (filters.assigneeId) count++;
    if (filters.taskType) count++;
    if (filters.dateField || filters.date) count++;
    if (filters.overdue) count++;
    if (filterScope) count++;
    return count;
  }, [filters, filterScope]);

  const selectedSavedFilter = useMemo(
    () => savedFilters.find((item) => item.id === selectedSavedFilterId) ?? null,
    [savedFilters, selectedSavedFilterId],
  );

  function resetFilters() {
    setFilters({
      search: "",
      statusId: "",
      priorityId: "",
      assigneeId: "",
      taskType: "",
      date: "",
      dateField: "",
      overdue: "",
    });
    setFilterScope("");
    setSelectedSavedFilterId("");
  }

  async function applyStatusChange(
    taskId: string,
    statusId: string,
    previous: Task,
    nextStatus: Status,
    postReleaseReason?: string,
  ) {
    const changedAt = new Date().toISOString();
    setImportMessage(null);
    setTasks((current) =>
      current.map((task) => {
        if (task.id !== taskId) return task;
        return {
          ...task,
          statusId,
          status: nextStatus,
          statusHistory: [
            ...(task.statusHistory ?? []),
            {
              id: `temp-${changedAt}`,
              taskId,
              fromStatusId: task.statusId,
              fromStatusName: task.status.name,
              toStatusId: statusId,
              toStatusName: nextStatus.name,
              changedAt,
            },
          ],
        };
      }),
    );

    const response = await fetch(`/api/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        statusId,
        ...(postReleaseReason ? { postReleaseReason } : {}),
      }),
    });

    if (response.ok) {
      const updated = (await response.json()) as Task;
      setTasks((current) =>
        current.map((task) => (task.id === taskId ? updated : task)),
      );
      setEditingTask((current) =>
        current?.id === taskId ? updated : current,
      );
      return true;
    }

    await loadData();
    setImportMessage({
      tone: "error",
      text: `บันทึกสถานะของ "${previous.name}" ไม่สำเร็จ — คืนค่าเดิมแล้ว`,
    });
    return false;
  }

  async function handleStatusChange(taskId: string, statusId: string) {
    const previous = tasks.find((task) => task.id === taskId);
    const nextStatus = statuses.find((item) => item.id === statusId);
    if (!previous || !nextStatus || previous.statusId === statusId) return;

    const denied = statusChangeDeniedReason(sessionRole, {
      ownTask: isOwnTask(previous, readCurrentMemberId()),
      nextStatusName: nextStatus.name,
    });
    if (denied) {
      setImportMessage({ tone: "error", text: denied });
      return;
    }

    const gateError = getPostReleaseReworkGateError({
      task: previous,
      nextStatusName: nextStatus.name,
      statusChanged: true,
    });
    if (gateError) {
      setImportMessage({ tone: "error", text: gateError });
      return;
    }

    if (
      isPostReleaseFlowChange({
        task: previous,
        nextStatusId: statusId,
        statusProvided: true,
      })
    ) {
      setPostReleaseStatusChange({
        taskId,
        statusId,
        taskName: previous.name,
        fromStatusName: previous.status.name,
        toStatusName: nextStatus.name,
      });
      return;
    }

    await applyStatusChange(taskId, statusId, previous, nextStatus);
  }

  function canMoveTaskTo(task: Task, status: Status) {
    return (
      statusChangeDeniedReason(sessionRole, {
        ownTask: isOwnTask(task, readCurrentMemberId()),
        nextStatusName: status.name,
      }) === null
    );
  }

  function openEditTask(task: Task) {
    setEditingTask(task);
    setCreateDefaultStatusId(undefined);
    setTaskDialogOpen(true);
  }

  function openCreateTask(statusId?: string) {
    if (!canCreateOrEditTasks(sessionRole)) {
      setImportMessage({
        tone: "error",
        text: "Role Viewer ไม่สามารถสร้าง task ได้",
      });
      return;
    }
    setEditingTask(null);
    setCreateDefaultStatusId(statusId ?? statuses[0]?.id);
    setTaskDialogOpen(true);
  }

  function focusCreateTask(statusId?: string) {
    if (!canCreateOrEditTasks(sessionRole)) {
      setImportMessage({
        tone: "error",
        text: "Role Viewer ไม่สามารถสร้าง task ได้",
      });
      return;
    }
    if (view === "kanban") {
      openCreateTask(statusId);
      return;
    }
    if (view !== "list") {
      setView("list");
    }
    setFocusCreateTrigger((current) => current + 1);
  }

  const onDockCreate = useEffectEvent(() => {
    focusCreateTask();
  });

  useEffect(() => {
    window.addEventListener("fwf-open-new-task", onDockCreate);
    return () => window.removeEventListener("fwf-open-new-task", onDockCreate);
  }, [onDockCreate]);

  async function handleProjectCreated(projectId: string) {
    await loadData();
    setSelectedProjectId(projectId);
  }

  async function handleSaved() {
    if (!selectedProjectId) return;
    const response = await fetch(`/api/tasks?projectId=${selectedProjectId}`);
    if (!response.ok) return;
    const data = await response.json();
    const nextTasks = Array.isArray(data) ? (data as Task[]) : [];
    setTasks(nextTasks);
    setEditingTask((current) =>
      current
        ? (nextTasks.find((task) => task.id === current.id) ?? null)
        : current,
    );
  }

  function handlePlanUatImported(message: string) {
    setImportMessage({ tone: "success", text: message });
    void handleSaved();
  }

  function handleTaskUpdated(updated: Task) {
    setTasks((current) =>
      current.map((task) => (task.id === updated.id ? updated : task)),
    );
    setEditingTask((current) =>
      current?.id === updated.id ? updated : current,
    );
  }

  // Display progress is already smoothed toward the scroll target.
  const motionProgress = reduceMotion
    ? shrinkProgress >= 0.5
      ? 1
      : 0
    : easeOutCubic(shrinkProgress);
  const chromePadY = rem(
    lerp(CHROME_PAD.yExpanded, CHROME_PAD.yCompact, motionProgress),
  );
  const topRowGap = rem(
    lerp(CHROME_PAD.gapExpanded, CHROME_PAD.gapCompact, motionProgress),
  );
  const filterPanelMt = rem(
    lerp(CHROME_PAD.filterMtExpanded, CHROME_PAD.filterMtCompact, motionProgress),
  );
  const filterPanelPad = rem(
    lerp(
      CHROME_PAD.filterPadExpanded,
      CHROME_PAD.filterPadCompact,
      motionProgress,
    ),
  );
  const filterPanelRadius = rem(
    lerp(
      CHROME_PAD.filterRadiusExpanded,
      CHROME_PAD.filterRadiusCompact,
      motionProgress,
    ),
  );
  const filterRowMt = rem(
    lerp(
      CHROME_PAD.filterRowMtExpanded,
      CHROME_PAD.filterRowMtCompact,
      motionProgress,
    ),
  );
  const filterRowMaxHeight = rem((1 - motionProgress) * 8.5);
  const toolbarExtraOpacity = 1 - motionProgress;
  const dashboardMaxHeight =
    dashboardHeight === null
      ? rem((1 - motionProgress) * 9)
      : `${Math.ceil((1 - motionProgress) * dashboardHeight)}px`;
  const mainPadY = rem(
    lerp(CHROME_PAD.mainYExpanded, CHROME_PAD.mainYCompact, motionProgress),
  );
  const fillViewport =
    view === "kanban" || view === "list" || view === "calendar";

  return (
    <>
      <div
        ref={pageRootRef}
        className={cn(
          fillViewport && "flex h-0 min-h-0 flex-1 flex-col overflow-hidden",
        )}
        onWheel={forwardWheelToList}
      >
      <div className="z-20 shrink-0 border-b border-slate-200/70 bg-white">
        <div
          className={cn("w-full", pageInsetX)}
          style={{
            paddingTop: chromePadY,
            paddingBottom: chromePadY,
          }}
        >
          <div
            className="flex flex-col lg:flex-row lg:items-center lg:justify-between"
            style={{ gap: topRowGap }}
          >
            <div className="flex min-w-0 items-center gap-2">
              <Link
                href="/projects"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-sm font-medium text-slate-600 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
                title="กลับไปโปรเจกต์ทั้งหมด"
              >
                <ArrowLeft className="h-4 w-4" />
                <span
                  className="hidden overflow-hidden whitespace-nowrap sm:inline"
                  style={{
                    opacity: motionProgress > 0.7 ? 0 : 1,
                    maxWidth: motionProgress > 0.7 ? 0 : "4.5rem",
                  }}
                >
                  โปรเจกต์
                </span>
              </Link>
              <div className="min-w-0 lg:hidden">
                <ProjectSwitcher
                  projects={projects}
                  selectedProjectId={selectedProjectId}
                  onSelect={setSelectedProjectId}
                  onCreateNew={
                    canManageSettings(sessionRole)
                      ? () => setProjectDialogOpen(true)
                      : undefined
                  }
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <div className="relative inline-flex h-9 w-full items-center rounded-xl bg-slate-100/90 p-1 sm:w-auto">
                <SlidingIndicator
                  activeSelector=":scope > [aria-pressed=true]"
                  className="rounded-lg bg-white shadow-[0_1px_3px_rgba(15,23,42,0.08)]"
                />
                {views.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setView(item.id)}
                    aria-pressed={view === item.id}
                    className={cn(
                      "relative z-[1] inline-flex h-full flex-1 items-center justify-center rounded-lg px-3 text-sm font-medium transition-colors sm:flex-none sm:px-3.5",
                      view === item.id
                        ? "text-slate-900"
                        : "text-slate-500 hover:text-slate-700",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div
                className="flex items-center gap-1 overflow-hidden"
                style={{
                  opacity:
                    motionProgress > 0.92
                      ? 0
                      : Math.max(0.45, toolbarExtraOpacity),
                  maxWidth: motionProgress > 0.92 ? 0 : "20rem",
                }}
              >
                {canCreateOrEditTasks(sessionRole) ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-9 rounded-xl border-slate-200 bg-white px-3 text-sm text-slate-600 shadow-sm"
                    onClick={() => {
                      setImportMessage(null);
                      setPlanUatOpen(true);
                    }}
                    disabled={!selectedProjectId}
                    title="ดึงจาก Plan UAT"
                  >
                    <Download className="h-4 w-4" />
                    <span className="hidden lg:inline">Plan UAT</span>
                  </Button>
                ) : null}
                {canManageSettings(sessionRole) ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-9 rounded-xl border-slate-200 bg-white px-3 text-sm text-slate-600 shadow-sm"
                    onClick={() => setSettingsOpen(true)}
                    title="Settings · WIP"
                  >
                    <Settings className="h-4 w-4" />
                    <span className="hidden lg:inline">Settings</span>
                  </Button>
                ) : null}
              </div>

              {canCreateOrEditTasks(sessionRole) ? (
                <Button
                  type="button"
                  className="hidden h-9 rounded-xl px-3.5 text-sm shadow-sm sm:inline-flex"
                  onClick={() => focusCreateTask()}
                  disabled={!selectedProjectId}
                >
                  <Plus className="h-4 w-4" />
                  <span
                    className="overflow-hidden whitespace-nowrap"
                    style={{
                      opacity: motionProgress > 0.72 ? 0 : 1,
                      maxWidth: motionProgress > 0.72 ? 0 : "6rem",
                    }}
                  >
                    New Task
                  </span>
                </Button>
              ) : null}
            </div>
          </div>

          <div
            className="border-t border-slate-100"
            style={{
              marginTop: filterPanelMt,
              paddingTop: filterPanelPad,
            }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-0 flex-1 sm:min-w-[14rem] lg:max-w-md">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <Input
                  className="h-9 rounded-xl border-slate-200/90 bg-slate-50/70 py-0 pr-8 pl-9 text-sm leading-9 transition-colors focus-visible:bg-white"
                  placeholder="ค้นหา task..."
                  value={filters.search}
                  onChange={(event) =>
                    setFilters((current) => ({
                      ...current,
                      search: event.target.value,
                    }))
                  }
                />
                {filters.search ? (
                  <button
                    type="button"
                    aria-label="ล้างคำค้นหา"
                    className="absolute top-1/2 right-2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-600"
                    onClick={() =>
                      setFilters((current) => ({ ...current, search: "" }))
                    }
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

              <div className="ml-auto hidden flex-wrap items-center gap-2 md:flex">
                <Select
                  aria-label="เรียงลำดับ"
                  className="h-9 w-auto min-w-[10.5rem] rounded-xl border-slate-200/90 bg-white py-0 text-xs font-medium leading-9 text-slate-700"
                  value={sortMode}
                  onChange={(event) =>
                    setSortMode(event.target.value as TaskSortMode)
                  }
                >
                  {TASK_SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>

                <div className="inline-flex h-9 items-center rounded-xl border border-slate-200/90 bg-white">
                  <Select
                    aria-label="Saved filter"
                    className="h-full w-40 rounded-none rounded-l-xl border-0 bg-transparent py-0 text-xs font-medium leading-9 text-slate-700 focus-within:ring-0"
                    value={selectedSavedFilterId}
                    onChange={(event) => {
                      const id = event.target.value;
                      setSelectedSavedFilterId(id);
                      const saved = savedFilters.find((item) => item.id === id);
                      if (saved) applySavedFilter(saved);
                    }}
                  >
                    <option value="">Saved filter</option>
                    {savedFilters.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </Select>
                  <span className="h-4 w-px bg-slate-200" aria-hidden />
                  <button
                    type="button"
                    className={cn(
                      "inline-flex h-full items-center gap-1.5 px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:pointer-events-none disabled:opacity-40",
                      !selectedSavedFilterId && "rounded-r-xl",
                    )}
                    onClick={openSaveFilterDialog}
                    disabled={!selectedProjectId}
                    title="บันทึกฟิลเตอร์ปัจจุบัน"
                  >
                    <Bookmark className="h-3.5 w-3.5" />
                    บันทึก
                  </button>
                  {selectedSavedFilterId ? (
                    <>
                      <span className="h-4 w-px bg-slate-200" aria-hidden />
                      <button
                        type="button"
                        className="inline-flex h-full items-center justify-center rounded-r-xl px-2 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                        onClick={() => setDeleteFilterConfirmOpen(true)}
                        title="ลบ saved filter ที่เลือก"
                        aria-label="ลบ saved filter ที่เลือก"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  ) : null}
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                className={cn(
                  "h-9 shrink-0 rounded-xl border-slate-200/90 bg-white text-xs font-medium",
                  (filtersOpen || activeFilterCount > 0) &&
                    "border-primary/40 bg-primary/[0.05] text-primary",
                  motionProgress < 0.45 && "md:hidden",
                )}
                onClick={() => setFiltersOpen((open) => !open)}
                aria-expanded={filtersOpen}
                aria-controls="task-filters"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                ตัวกรอง
                {activeFilterCount > 0 ? (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-caption font-semibold text-white">
                    {activeFilterCount}
                  </span>
                ) : null}
              </Button>
            </div>

            <div
              id="task-filters"
              className={cn(
                "flex w-full flex-wrap items-center gap-1.5 overflow-hidden",
                filtersOpen ? "flex" : "hidden md:flex",
              )}
              style={{
                marginTop: filtersOpen
                  ? rem(CHROME_PAD.filterRowMtExpanded)
                  : filterRowMt,
                maxHeight: filtersOpen ? "40rem" : filterRowMaxHeight,
                opacity: filtersOpen
                  ? 1
                  : Math.max(0, 1 - motionProgress * 1.05),
                pointerEvents:
                  filtersOpen || motionProgress < 0.88 ? "auto" : "none",
              }}
              aria-hidden={!filtersOpen && motionProgress > 0.9}
            >
              <Select
                className={cn(
                  "h-8 w-[calc(50%-0.2rem)] rounded-lg border-slate-200/90 bg-white py-0 text-xs leading-8 sm:w-32",
                  filters.statusId &&
                    "border-primary/40 bg-primary/[0.05] font-medium text-primary",
                )}
                value={filters.statusId}
                onChange={(event) =>
                  setFilters((current) => ({
                    ...current,
                    statusId: event.target.value,
                  }))
                }
              >
                <option value="">สถานะ</option>
                {statuses.map((status) => (
                  <option key={status.id} value={status.id}>
                    {status.name}
                  </option>
                ))}
              </Select>
              <Select
                className={cn(
                  "h-8 w-[calc(50%-0.2rem)] rounded-lg border-slate-200/90 bg-white py-0 text-xs leading-8 sm:w-28",
                  filters.priorityId &&
                    "border-primary/40 bg-primary/[0.05] font-medium text-primary",
                )}
                value={filters.priorityId}
                onChange={(event) =>
                  setFilters((current) => ({
                    ...current,
                    priorityId: event.target.value,
                  }))
                }
              >
                <option value="">Priority</option>
                {priorities.map((priority) => (
                  <option key={priority.id} value={priority.id}>
                    {priority.label}
                  </option>
                ))}
              </Select>
              <Select
                className={cn(
                  "h-8 w-[calc(50%-0.2rem)] rounded-lg border-slate-200/90 bg-white py-0 text-xs leading-8 sm:w-32",
                  filters.assigneeId &&
                    "border-primary/40 bg-primary/[0.05] font-medium text-primary",
                )}
                value={filters.assigneeId}
                onChange={(event) =>
                  setFilters((current) => ({
                    ...current,
                    assigneeId: event.target.value,
                  }))
                }
              >
                <option value="">Assignee</option>
                {teamMembers.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.nickname}
                  </option>
                ))}
              </Select>
              <Select
                className={cn(
                  "h-8 w-[calc(50%-0.2rem)] rounded-lg border-slate-200/90 bg-white py-0 text-xs leading-8 sm:w-28",
                  filters.taskType &&
                    "border-primary/40 bg-primary/[0.05] font-medium text-primary",
                )}
                value={filters.taskType}
                onChange={(event) =>
                  setFilters((current) => ({
                    ...current,
                    taskType: event.target.value,
                  }))
                }
              >
                <option value="">ตำแหน่ง / หน้าที่</option>
                {taskTypes.map((type) => (
                  <option key={type.id} value={type.name}>
                    {type.name}
                  </option>
                ))}
              </Select>
              {view === "list" ? (
                <>
                  <Select
                    className={cn(
                      "h-8 w-[calc(50%-0.2rem)] rounded-lg border-slate-200/90 bg-white py-0 text-xs leading-8 sm:w-36",
                      filters.dateField &&
                        "border-primary/40 bg-primary/[0.05] font-medium text-primary",
                    )}
                    value={filters.dateField}
                    onChange={(event) =>
                      setFilters((current) => ({
                        ...current,
                        dateField: event.target.value as TaskDateFilterField,
                      }))
                    }
                  >
                    <option value="">ทุกวันที่</option>
                    <option value="startDate">Start</option>
                    <option value="endDate">End</option>
                    <option value="uatDate">Timeline UAT</option>
                    <option value="prdDate">Timeline PRD</option>
                  </Select>
                  <DateInput
                    compact
                    aria-label="กรองวันที่"
                    className={cn(
                      "h-8 w-[calc(50%-0.2rem)] rounded-lg border-slate-200/90 bg-white text-xs sm:w-36",
                      filters.date &&
                        "border-primary/40 bg-primary/[0.05] font-medium text-primary",
                    )}
                    value={filters.date}
                    onChange={(event) =>
                      setFilters((current) => ({
                        ...current,
                        date: event.target.value,
                      }))
                    }
                  />
                </>
              ) : null}
              <Select
                className={cn(
                  "h-8 w-[calc(50%-0.2rem)] rounded-lg border-slate-200/90 bg-white py-0 text-xs leading-8 sm:w-32",
                  filters.overdue &&
                    "border-red-300 bg-red-50/70 font-medium text-red-700",
                )}
                value={filters.overdue}
                onChange={(event) =>
                  setFilters((current) => ({
                    ...current,
                    overdue: event.target.value as TaskOverdueFilter,
                  }))
                }
              >
                <option value="">กำหนดส่ง</option>
                <option value="overdue">เกินกำหนด</option>
              </Select>
              <Select
                className={cn(
                  "h-8 w-[calc(50%-0.2rem)] rounded-lg border-slate-200/90 bg-white py-0 text-xs leading-8 sm:w-36",
                  filterScope &&
                    "border-primary/40 bg-primary/[0.05] font-medium text-primary",
                )}
                value={filterScope}
                onChange={(event) =>
                  setFilterScope(event.target.value as FilterScope)
                }
              >
                <option value="">ขอบเขต</option>
                <option value="postRelease">เคยปรับหลังขึ้น</option>
                <option value="rework">Modify / HOLD</option>
              </Select>

              {/* Mobile-only sort & saved filter controls */}
              <div className="flex w-full flex-wrap items-center gap-1.5 pt-1 md:hidden">
                <Select
                  aria-label="เรียงลำดับ"
                  className="h-8 flex-1 rounded-lg border-slate-200/90 bg-white py-0 text-xs leading-8"
                  value={sortMode}
                  onChange={(event) =>
                    setSortMode(event.target.value as TaskSortMode)
                  }
                >
                  {TASK_SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
                <Select
                  aria-label="Saved filter"
                  className="h-8 flex-1 rounded-lg border-slate-200/90 bg-white py-0 text-xs leading-8"
                  value={selectedSavedFilterId}
                  onChange={(event) => {
                    const id = event.target.value;
                    setSelectedSavedFilterId(id);
                    const saved = savedFilters.find((item) => item.id === id);
                    if (saved) applySavedFilter(saved);
                  }}
                >
                  <option value="">Saved filter</option>
                  {savedFilters.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 rounded-lg px-2.5 text-xs"
                  onClick={openSaveFilterDialog}
                  disabled={!selectedProjectId}
                >
                  <Bookmark className="h-3.5 w-3.5" />
                  บันทึก
                </Button>
                {selectedSavedFilterId ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 rounded-lg px-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    onClick={() => setDeleteFilterConfirmOpen(true)}
                    aria-label="ลบ saved filter ที่เลือก"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                ) : null}
              </div>

              {activeFilterCount > 0 || filters.search ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
                >
                  <X className="h-3.5 w-3.5" />
                  ล้างตัวกรอง
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <main
        className={cn(
          "relative w-full",
          pageInsetX,
          fillViewport && "flex min-h-0 flex-1 flex-col overflow-hidden",
        )}
        style={{
          paddingTop: mainPadY,
          paddingBottom: mainPadY,
        }}
      >
        {importMessage ? (
          <div
            className={cn(
              "mb-4 flex shrink-0 items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm",
              importMessage.tone === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-amber-200 bg-amber-50 text-amber-900",
            )}
          >
            <p>{importMessage.text}</p>
            <button
              type="button"
              className="shrink-0 text-xs font-medium underline-offset-2 hover:underline"
              onClick={() => setImportMessage(null)}
            >
              ปิด
            </button>
          </div>
        ) : null}
        {error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700">
            {error}
          </div>
        ) : loading ? (
          <LoadingCard />
        ) : projects.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <h3 className="text-base font-semibold text-slate-800">
              ยังไม่มีโปรเจกต์
            </h3>
            <p className="mt-2 text-sm text-slate-500">
              สร้างโปรเจกต์แรกเพื่อเริ่มจัดการ task
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <Button type="button" onClick={() => setProjectDialogOpen(true)}>
                <Plus className="h-4 w-4" />
                สร้างโปรเจกต์ใหม่
              </Button>
              <Button type="button" variant="outline" asChild>
                <Link href="/projects">ดูโปรเจกต์ทั้งหมด</Link>
              </Button>
            </div>
          </div>
        ) : (
          <div
            className={cn(
              "relative min-h-[280px] space-y-4",
              fillViewport && "flex min-h-0 flex-1 flex-col",
            )}
          >
            {view !== "calendar" ? (
              <div
                className="shrink-0 overflow-hidden"
                style={{
                  maxHeight: dashboardMaxHeight,
                  opacity: Math.max(0, 1 - motionProgress * 1.05),
                  marginBottom: rem(Math.max(0, 1 - motionProgress) * 0.75),
                  pointerEvents: motionProgress > 0.88 ? "none" : "auto",
                }}
                aria-hidden={motionProgress > 0.9}
              >
                <div ref={measureDashboard}>
                <TaskDashboardBar
                  tasks={tasks}
                  statuses={statuses}
                  overdueActive={filters.overdue === "overdue"}
                  onOverdueClick={() =>
                    setFilters((current) => ({
                      ...current,
                      overdue:
                        current.overdue === "overdue" ? "" : "overdue",
                    }))
                  }
                  activeStatusId={filters.statusId}
                  onStatusClick={(statusId) =>
                    setFilters((current) => ({
                      ...current,
                      statusId:
                        current.statusId === statusId ? "" : statusId,
                    }))
                  }
                />
                </div>
              </div>
            ) : null}
            {tasksLoading ? (
              <LoadingOverlay label="กำลังโหลด task..." />
            ) : null}
            {view === "list" ? (
              <div className="min-h-0 flex-1 overflow-hidden">
                <TaskListView
                  tasks={filteredTasks}
                  statuses={statuses}
                  priorities={priorities}
                  teamMembers={teamMembers}
                  taskTypes={taskTypes}
                  projectId={selectedProjectId}
                  onEditTask={openEditTask}
                  onStatusChange={handleStatusChange}
                  canMoveTo={canMoveTaskTo}
                  onTaskUpdated={handleTaskUpdated}
                  onSaved={handleSaved}
                  focusCreateTrigger={focusCreateTrigger}
                  onScrollOffset={handleContentScrollOffset}
                />
              </div>
            ) : view === "kanban" ? (
              <div className="min-h-0 flex-1 overflow-hidden">
                <TaskKanbanView
                  tasks={filteredTasks}
                  statuses={statuses}
                  wipLimits={selectedProject?.wipLimits ?? {}}
                  onStatusChange={handleStatusChange}
                  onEditTask={openEditTask}
                  onStartCreate={openCreateTask}
                  onScrollOffset={handleContentScrollOffset}
                />
              </div>
            ) : (
              <div className="min-h-0 flex-1 overflow-hidden">
                <TaskCalendarView
                  tasks={filteredTasks}
                  taskTypes={taskTypes}
                  onEditTask={openEditTask}
                  onViewModeChange={setView}
                  onScrollOffset={handleContentScrollOffset}
                />
              </div>
            )}
          </div>
        )}
      </main>
      </div>

      <PlanUatImportDialog
        open={planUatOpen}
        onOpenChange={setPlanUatOpen}
        projectId={selectedProjectId}
        statuses={statuses}
        onImported={handlePlanUatImported}
      />

      <ProjectFormDialog
        open={projectDialogOpen}
        onOpenChange={setProjectDialogOpen}
        onSaved={handleProjectCreated}
      />

      <TaskFormDialog
        open={taskDialogOpen}
        onOpenChange={(open) => {
          setTaskDialogOpen(open);
          if (!open) {
            setEditingTask(null);
            setCreateDefaultStatusId(undefined);
          }
        }}
        task={editingTask}
        statuses={statuses}
        priorities={priorities}
        teamMembers={teamMembers}
        taskTypes={taskTypes}
        projectTasks={tasks}
        projectId={selectedProjectId}
        defaultStatusId={createDefaultStatusId}
        onSaved={handleSaved}
      />

      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        statuses={statuses}
        teamMembers={teamMembers}
        priorities={priorities}
        taskTypes={taskTypes}
        project={selectedProject}
        onChanged={async () => {
          await loadData();
          await handleSaved();
        }}
      />

      <PostReleaseReasonDialog
        open={Boolean(postReleaseStatusChange)}
        onOpenChange={(open) => {
          if (postReleaseSaving) return;
          if (!open) setPostReleaseStatusChange(null);
        }}
        loading={postReleaseSaving}
        summary={
          postReleaseStatusChange
            ? `${postReleaseStatusChange.taskName}: ${postReleaseStatusChange.fromStatusName} → ${postReleaseStatusChange.toStatusName}`
            : undefined
        }
        onConfirm={async (reason) => {
          if (!postReleaseStatusChange) return;
          const previous = tasks.find(
            (task) => task.id === postReleaseStatusChange.taskId,
          );
          const nextStatus = statuses.find(
            (item) => item.id === postReleaseStatusChange.statusId,
          );
          if (!previous || !nextStatus) {
            setPostReleaseStatusChange(null);
            return;
          }
          setPostReleaseSaving(true);
          try {
            const ok = await applyStatusChange(
              postReleaseStatusChange.taskId,
              postReleaseStatusChange.statusId,
              previous,
              nextStatus,
              reason,
            );
            if (ok) setPostReleaseStatusChange(null);
          } finally {
            setPostReleaseSaving(false);
          }
        }}
      />

      <Dialog
        open={saveFilterOpen}
        onOpenChange={(open) => {
          if (saveFilterSaving) return;
          setSaveFilterOpen(open);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Bookmark className="h-4 w-4 text-primary" />
              บันทึกฟิลเตอร์
            </DialogTitle>
            <DialogDescription>
              ตั้งชื่อฟิลเตอร์เพื่อเรียกใช้เงื่อนไขการกรองปัจจุบันได้ทันที
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveCurrentFilter} className="space-y-4">
            <div>
              <Label htmlFor="saved-filter-name">ชื่อฟิลเตอร์ *</Label>
              <Input
                id="saved-filter-name"
                autoFocus
                placeholder="เช่น งานเกินกำหนดของฉัน, UAT สัปดาห์นี้"
                value={saveFilterName}
                onChange={(event) => {
                  setSaveFilterName(event.target.value);
                  if (saveFilterError) setSaveFilterError(null);
                }}
              />
            </div>
            {saveFilterError ? (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {saveFilterError}
              </p>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={saveFilterSaving}
                onClick={() => setSaveFilterOpen(false)}
              >
                ยกเลิก
              </Button>
              <Button type="submit" disabled={saveFilterSaving}>
                {saveFilterSaving ? "กำลังบันทึก..." : "บันทึกฟิลเตอร์"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteFilterConfirmOpen}
        onOpenChange={(open) => {
          if (deleteFilterDeleting) return;
          setDeleteFilterConfirmOpen(open);
        }}
        title="ลบฟิลเตอร์ที่บันทึก?"
        description={
          selectedSavedFilter
            ? `ต้องการลบฟิลเตอร์ "${selectedSavedFilter.name}" ออกจากโปรเจกต์นี้หรือไม่`
            : "ต้องการลบฟิลเตอร์ที่เลือกหรือไม่"
        }
        confirmLabel="ลบฟิลเตอร์"
        loading={deleteFilterDeleting}
        onConfirm={handleDeleteSavedFilter}
      />
    </>
  );
}
