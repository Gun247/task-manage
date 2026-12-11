"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  Flag,
  Lock,
  PauseCircle,
  Play,
  RefreshCw,
  Send,
  Target,
} from "lucide-react";
import { GlassPanel, PageHeader, PageMain } from "@/components/page-layout";
import { PostReleaseReasonDialog } from "@/components/post-release-reason-dialog";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label, Textarea } from "@/components/ui/input";
import { LoadingButtonContent, LoadingCard } from "@/components/ui/loading";
import { readMemberSession } from "@/lib/current-member";
import {
  MISSION_STATUS,
  buildMissionBoard,
  dueLabel,
  openBlockers,
  queueReason,
  statusKey,
} from "@/lib/missions";
import {
  getPostReleaseReworkGateError,
  isPostReleaseFlowChange,
} from "@/lib/post-release-change";
import type { Status, Task, TaskLink } from "@/lib/types";
import { cn } from "@/lib/utils";

const PROBLEM_REASONS = [
  "รอข้อมูลหรือคำตอบจากคนอื่น",
  "รองานอื่นให้เสร็จก่อน",
  "โจทย์ไม่ชัด ต้องคุยเพิ่ม",
  "อื่นๆ",
];

type Toast = { tone: "success" | "error"; text: string } | null;

function taskHref(task: Task) {
  return `/tasks?project=${encodeURIComponent(task.projectId)}&task=${encodeURIComponent(task.id)}`;
}

function DueChip({ task }: { task: Task }) {
  const due = dueLabel(task);
  if (!due) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium",
        due.tone === "danger" && "bg-red-50 text-red-700",
        due.tone === "warn" && "bg-amber-50 text-amber-800",
        due.tone === "muted" && "bg-slate-100 text-slate-600",
      )}
    >
      <Clock className="h-3 w-3" aria-hidden />
      {due.text}
    </span>
  );
}

function StatusChip({ task }: { task: Task }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium"
      style={{
        backgroundColor: `${task.status.color}1a`,
        color: task.status.color,
      }}
    >
      {task.status.name}
    </span>
  );
}

function PriorityChip({ task }: { task: Task }) {
  if (!task.priority) return null;
  return (
    <span
      className="rounded-md px-1.5 py-0.5 text-[11px] font-semibold"
      style={{
        backgroundColor: `${task.priority.color}1a`,
        color: task.priority.color,
      }}
    >
      {task.priority.label}
    </span>
  );
}

export function MissionsPageContent() {
  const [session] = useState(() => readMemberSession());
  const memberId = session?.id ?? "";
  const [tasks, setTasks] = useState<Task[]>([]);
  const [statuses, setStatuses] = useState<Status[]>([]);
  const [linksByTask, setLinksByTask] = useState<Record<string, TaskLink[]>>({});
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast>(null);

  const [confirmUat, setConfirmUat] = useState<Task | null>(null);
  const [reasonFor, setReasonFor] = useState<{ task: Task; to: string } | null>(
    null,
  );
  const [problemTask, setProblemTask] = useState<Task | null>(null);
  const [problemReason, setProblemReason] = useState(PROBLEM_REASONS[0]);
  const [problemDetail, setProblemDetail] = useState("");
  const [problemSending, setProblemSending] = useState(false);

  const load = useCallback(async () => {
    try {
      const [taskRes, statusRes] = await Promise.all([
        fetch("/api/tasks"),
        fetch("/api/statuses"),
      ]);
      if (!taskRes.ok || !statusRes.ok) throw new Error("load failed");
      const allTasks = (await taskRes.json()) as Task[];
      const allStatuses = (await statusRes.json()) as Status[];
      // Links are not in the list payload; fetch them for my open tasks only.
      const mine = buildMissionBoard(allTasks, memberId, {}).queue;
      const linkEntries = await Promise.all(
        mine.map(async (task) => {
          const res = await fetch(`/api/tasks/${task.id}/links`);
          const links = res.ok ? ((await res.json()) as TaskLink[]) : [];
          return [task.id, links] as const;
        }),
      );
      setTasks(allTasks);
      setStatuses(allStatuses);
      setLinksByTask(Object.fromEntries(linkEntries));
      setLoadError(null);
    } catch {
      setLoadError("โหลดภารกิจไม่สำเร็จ ตรวจการเชื่อมต่อแล้วลองใหม่");
    } finally {
      setLoaded(true);
    }
  }, [memberId]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void load();
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const board = useMemo(
    () => buildMissionBoard(tasks, memberId, linksByTask),
    [tasks, memberId, linksByTask],
  );
  const current = board.queue.find((task) => !board.blocked.has(task.id));
  const upNext = board.queue.filter((task) => task.id !== current?.id);

  async function patchStatus(task: Task, toName: string, reason?: string) {
    const next = statuses.find(
      (status) => status.name.toLowerCase() === toName.toLowerCase(),
    );
    if (!next) {
      setToast({ tone: "error", text: `ไม่พบสถานะ ${toName} ในระบบ` });
      return;
    }
    setBusyId(task.id);
    try {
      const response = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          statusId: next.id,
          ...(reason ? { postReleaseReason: reason } : {}),
        }),
      });
      const data = (await response.json().catch(() => null)) as
        | (Task & { error?: string })
        | null;
      if (!response.ok || !data?.id) {
        setToast({
          tone: "error",
          text: data?.error ?? "เปลี่ยนสถานะไม่สำเร็จ ลองใหม่อีกครั้ง",
        });
        return;
      }
      setTasks((list) => list.map((item) => (item.id === data.id ? data : item)));
      setReasonFor(null);
      setToast({
        tone: "success",
        text:
          next.name.toLowerCase() === MISSION_STATUS.uat
            ? `ส่ง “${task.name}” ขึ้น UAT แล้ว`
            : `เริ่มทำ “${task.name}” แล้ว`,
      });
    } finally {
      setBusyId(null);
    }
  }

  function requestMove(task: Task, toName: string) {
    const next = statuses.find(
      (status) => status.name.toLowerCase() === toName.toLowerCase(),
    );
    const gate = getPostReleaseReworkGateError({
      task,
      nextStatusName: toName,
      statusChanged: true,
    });
    if (gate) {
      setToast({ tone: "error", text: gate });
      return;
    }
    if (
      next &&
      isPostReleaseFlowChange({
        task,
        nextStatusId: next.id,
        statusProvided: true,
      })
    ) {
      setReasonFor({ task, to: toName });
      return;
    }
    void patchStatus(task, toName);
  }

  function sendToUat(task: Task) {
    const subtasks = task.subtasks ?? [];
    if (subtasks.some((item) => !item.isDone)) {
      setConfirmUat(task);
      return;
    }
    requestMove(task, "UAT");
  }

  function openProblem(task: Task) {
    setProblemTask(task);
    setProblemReason(PROBLEM_REASONS[0]);
    setProblemDetail("");
  }

  async function sendProblem() {
    if (!problemTask) return;
    setProblemSending(true);
    try {
      const detail = problemDetail.trim();
      const response = await fetch(`/api/tasks/${problemTask.id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          body: `[ติดปัญหา] ${problemReason}${detail ? ` — ${detail}` : ""}`,
          notifyOwner: true,
        }),
      });
      if (!response.ok) {
        setToast({ tone: "error", text: "ส่งเรื่องไม่สำเร็จ ลองใหม่อีกครั้ง" });
        return;
      }
      const owner = problemTask.owner?.nickname;
      setToast({
        tone: "success",
        text: owner
          ? `แจ้ง ${owner} แล้ว ดูคำตอบได้ที่แท็บ Activity ของงาน`
          : "บันทึกเป็นคอมเมนต์แล้ว งานนี้ยังไม่มีเจ้าของงาน จึงแจ้งเฉพาะผู้ติดตาม",
      });
      setProblemTask(null);
    } finally {
      setProblemSending(false);
    }
  }

  const header = (
    <PageHeader
      icon={<Target className="h-4 w-4" />}
      title="ภารกิจของฉัน"
      description="งานที่คุณรับผิดชอบ เรียงให้แล้วว่าควรทำอะไรก่อน"
    />
  );

  if (!loaded) {
    return (
      <>
        {header}
        <PageMain>
          <LoadingCard label="กำลังโหลดภารกิจ..." />
        </PageMain>
      </>
    );
  }

  if (loadError) {
    return (
      <>
        {header}
        <PageMain>
          <GlassPanel className="mx-auto max-w-lg px-6 py-10 text-center">
            <p className="text-sm text-slate-700">{loadError}</p>
            <Button className="mt-4" variant="outline" onClick={() => void load()}>
              <RefreshCw className="h-4 w-4" />
              ลองใหม่
            </Button>
          </GlassPanel>
        </PageMain>
      </>
    );
  }

  const currentSubtasks = current?.subtasks ?? [];
  const doneSubtasks = currentSubtasks.filter((item) => item.isDone).length;
  const currentKey = current ? statusKey(current) : "";

  return (
    <>
      {header}
      <PageMain className="space-y-4">
        <p className="text-sm text-slate-600">
          สวัสดี <b className="text-slate-900">{session?.nickname}</b> · ค้างอยู่{" "}
          {board.queue.length} งาน · รอตรวจ UAT {board.waitingUat.length} · สำเร็จแล้ว{" "}
          {board.finishedCount}
        </p>

        {board.ownCount === 0 ? (
          <GlassPanel className="px-6 py-12 text-center">
            <Target className="mx-auto h-8 w-8 text-slate-300" aria-hidden />
            <p className="mt-3 font-semibold text-slate-900">
              ยังไม่มีงานที่มอบหมายให้คุณ
            </p>
            <p className="mt-1 text-sm text-slate-500">
              เมื่อมีคนใส่ชื่อคุณเป็นผู้รับผิดชอบหรือเจ้าของงาน งานจะขึ้นที่นี่
            </p>
          </GlassPanel>
        ) : !current ? (
          <GlassPanel className="px-6 py-12 text-center">
            <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500" aria-hidden />
            <p className="mt-3 font-semibold text-slate-900">ไม่มีงานค้างให้ทำตอนนี้</p>
            <p className="mt-1 text-sm text-slate-500">
              {board.queue.length > 0
                ? "งานที่เหลือรองานอื่นให้เสร็จก่อน ระบบจะขึ้นให้เองเมื่อปลดล็อก"
                : "งานถูกตีกลับจาก UAT หรือมีงานใหม่เมื่อไร จะขึ้นที่นี่"}
            </p>
          </GlassPanel>
        ) : (
          <GlassPanel className="border-primary/30 p-5 shadow-[0_8px_24px_rgba(15,23,42,0.06)]">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="rounded-full bg-primary/10 px-2 py-0.5 font-semibold text-primary">
                ทำอันนี้ก่อน
              </span>
              <span>{queueReason(current)}</span>
              <span aria-hidden>·</span>
              <span className="truncate">{current.project?.name}</span>
            </div>
            <h2 className="mt-2 text-xl font-bold leading-snug text-slate-900">
              {current.name}
            </h2>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <StatusChip task={current} />
              <PriorityChip task={current} />
              <DueChip task={current} />
              {current.owner ? (
                <span className="text-[11px] text-slate-500">
                  เจ้าของงาน {current.owner.nickname}
                </span>
              ) : null}
            </div>

            {currentSubtasks.length > 0 ? (
              <div className="mt-4">
                <div className="flex items-center justify-between text-xs font-medium text-slate-600">
                  <span>ขั้นตอนย่อย</span>
                  <span>
                    {doneSubtasks}/{currentSubtasks.length}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-emerald-500"
                    style={{
                      width: `${(doneSubtasks / currentSubtasks.length) * 100}%`,
                    }}
                  />
                </div>
                <ul className="mt-2 space-y-1">
                  {currentSubtasks.map((item) => (
                    <li
                      key={item.id}
                      className={cn(
                        "flex items-center gap-2 text-sm",
                        item.isDone ? "text-slate-400 line-through" : "text-slate-700",
                      )}
                    >
                      {item.isDone ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" aria-label="เสร็จแล้ว" />
                      ) : (
                        <Circle className="h-4 w-4 shrink-0 text-slate-300" aria-label="ยังไม่เสร็จ" />
                      )}
                      {item.name}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="mt-5 flex flex-wrap items-center gap-2">
              {currentKey === MISSION_STATUS.inProgress ? (
                <Button
                  disabled={busyId === current.id}
                  onClick={() => sendToUat(current)}
                >
                  <LoadingButtonContent
                    loading={busyId === current.id}
                    loadingText="กำลังส่ง..."
                  >
                    <Send className="h-4 w-4" />
                    ส่งขึ้น UAT
                  </LoadingButtonContent>
                </Button>
              ) : (
                <Button
                  disabled={busyId === current.id}
                  onClick={() => requestMove(current, "In Progress")}
                >
                  <LoadingButtonContent
                    loading={busyId === current.id}
                    loadingText="กำลังเริ่ม..."
                  >
                    <Play className="h-4 w-4" />
                    {currentKey === MISSION_STATUS.modify ? "แก้ต่อ" : "เริ่มทำ"}
                  </LoadingButtonContent>
                </Button>
              )}
              <Button variant="outline" onClick={() => openProblem(current)}>
                <Flag className="h-4 w-4" />
                ติดปัญหา
              </Button>
              <Button variant="ghost" asChild>
                <Link href={taskHref(current)}>
                  <ExternalLink className="h-4 w-4" />
                  เปิดรายละเอียด
                </Link>
              </Button>
            </div>
          </GlassPanel>
        )}

        {upNext.length > 0 ? (
          <GlassPanel className="overflow-hidden">
            <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-900">
              คิวถัดไป
              <span className="ml-2 font-normal text-slate-500">
                เรียงจากงานที่ถูกตีกลับ กำลังทำ วันครบกำหนด แล้วจึง Priority
              </span>
            </h2>
            <ol className="divide-y divide-slate-100">
              {upNext.map((task, index) => {
                const blockers = openBlockers(linksByTask[task.id]);
                const isBlocked = board.blocked.has(task.id);
                const key = statusKey(task);
                return (
                  <li key={task.id} className="flex items-center gap-3 px-4 py-3">
                    <span className="w-5 shrink-0 text-center text-sm font-semibold text-slate-400">
                      {isBlocked ? <Lock className="mx-auto h-4 w-4" aria-label="ถูกล็อก" /> : index + 2}
                    </span>
                    <div className="min-w-0 flex-1">
                      <Link
                        href={taskHref(task)}
                        className="line-clamp-1 text-sm font-medium text-slate-900 hover:underline"
                      >
                        {task.name}
                      </Link>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <StatusChip task={task} />
                        <PriorityChip task={task} />
                        <DueChip task={task} />
                        {isBlocked ? (
                          <span className="text-[11px] text-slate-500">
                            รอ “{blockers[0]?.otherTask.name}” เสร็จก่อน
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            {task.project?.name}
                          </span>
                        )}
                      </div>
                    </div>
                    {!isBlocked && key !== MISSION_STATUS.inProgress ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === task.id}
                        onClick={() => requestMove(task, "In Progress")}
                      >
                        {key === MISSION_STATUS.modify ? "แก้ต่อ" : "เริ่มทำ"}
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          </GlassPanel>
        ) : null}

        {board.waitingUat.length > 0 || board.onHold.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2">
            <GlassPanel className="p-4">
              <h2 className="text-sm font-semibold text-slate-900">
                รอตรวจ UAT ({board.waitingUat.length})
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                ถ้าถูกตีกลับ งานจะกลับมาอยู่บนสุดของคิว
              </p>
              <ul className="mt-2 space-y-1.5">
                {board.waitingUat.map((task) => (
                  <li key={task.id}>
                    <Link href={taskHref(task)} className="line-clamp-1 text-sm text-slate-700 hover:underline">
                      {task.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </GlassPanel>
            <GlassPanel className="p-4">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <PauseCircle className="h-4 w-4 text-slate-400" aria-hidden />
                พักอยู่ (HOLD) ({board.onHold.length})
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                เจ้าของงานเป็นคนพักและปลดพักงาน
              </p>
              <ul className="mt-2 space-y-1.5">
                {board.onHold.map((task) => (
                  <li key={task.id}>
                    <Link href={taskHref(task)} className="line-clamp-1 text-sm text-slate-700 hover:underline">
                      {task.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </GlassPanel>
          </div>
        ) : null}

        {toast ? (
          <div
            role="status"
            aria-live="polite"
            className={cn(
              "fixed bottom-24 left-1/2 z-50 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-xl px-4 py-2.5 text-sm shadow-lg lg:bottom-6",
              toast.tone === "success"
                ? "bg-slate-900 text-white"
                : "bg-red-600 text-white",
            )}
          >
            {toast.text}
          </div>
        ) : null}
      </PageMain>

      <ConfirmDialog
        open={confirmUat !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmUat(null);
        }}
        title="ขั้นตอนย่อยยังไม่ครบ ส่งขึ้น UAT เลยไหม?"
        description={
          confirmUat
            ? `ทำเสร็จ ${(confirmUat.subtasks ?? []).filter((item) => item.isDone).length}/${(confirmUat.subtasks ?? []).length} ขั้นตอน ผู้ตรวจ UAT จะเห็นว่ายังไม่ครบ`
            : ""
        }
        confirmLabel="ส่งขึ้น UAT"
        destructive={false}
        onConfirm={() => {
          const task = confirmUat;
          setConfirmUat(null);
          if (task) requestMove(task, "UAT");
        }}
      />

      <PostReleaseReasonDialog
        open={reasonFor !== null}
        onOpenChange={(open) => {
          if (!open) setReasonFor(null);
        }}
        loading={busyId !== null}
        summary={reasonFor ? `${reasonFor.task.name} → ${reasonFor.to}` : undefined}
        onConfirm={async (reason) => {
          if (reasonFor) await patchStatus(reasonFor.task, reasonFor.to, reason);
        }}
      />

      <Dialog
        open={problemTask !== null}
        onOpenChange={(open) => {
          if (!open && !problemSending) setProblemTask(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>ติดปัญหาตรงไหน?</DialogTitle>
            <DialogDescription>
              งานยังเป็น In Progress ระบบส่งเรื่องนี้เป็นคอมเมนต์
              {problemTask?.owner
                ? `และแจ้ง ${problemTask.owner.nickname} (เจ้าของงาน)`
                : ""}{" "}
              ถ้าต้องพักงาน เจ้าของงานจะเปลี่ยนเป็น HOLD ให้
            </DialogDescription>
          </DialogHeader>
          <fieldset className="space-y-1.5">
            <legend className="mb-1.5 text-sm font-medium text-slate-800">
              ติดเรื่องอะไร
            </legend>
            {PROBLEM_REASONS.map((reason) => (
              <label
                key={reason}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border px-3 text-sm",
                  problemReason === reason
                    ? "border-primary bg-primary/5"
                    : "border-slate-200",
                )}
              >
                <input
                  type="radio"
                  name="problem-reason"
                  checked={problemReason === reason}
                  onChange={() => setProblemReason(reason)}
                />
                {reason}
              </label>
            ))}
          </fieldset>
          <div>
            <Label htmlFor="problem-detail">รายละเอียด (ไม่บังคับ)</Label>
            <Textarea
              id="problem-detail"
              rows={3}
              className="mt-1.5"
              value={problemDetail}
              onChange={(event) => setProblemDetail(event.target.value)}
              placeholder="เช่น รอ Fah ยืนยันสูตรคำนวณ"
            />
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={problemSending}
              onClick={() => setProblemTask(null)}
            >
              ยกเลิก
            </Button>
            <Button disabled={problemSending} onClick={() => void sendProblem()}>
              <LoadingButtonContent loading={problemSending} loadingText="กำลังส่ง...">
                แจ้งเจ้าของงาน
              </LoadingButtonContent>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
