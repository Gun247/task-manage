import { requireMember } from "@/lib/auth";
import { NextResponse } from "next/server";
import { deleteTask, getTaskById, listStatuses, updateTask } from "@/lib/db";
import {
  canCreateOrEditTasks,
  isOwnTask,
  statusChangeDeniedReason,
} from "@/lib/roles";
import type { Status, Task } from "@/lib/types";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const task = await getTaskById(id);
    if (!task) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }
    return NextResponse.json(task);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load task" },
      { status: 500 },
    );
  }
}

/** Fields a Viewer may send: a status move (plus the post-release reason it may need). */
const VIEWER_FIELDS = new Set(["statusId", "postReleaseReason"]);

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireMember(request);
  if (auth instanceof NextResponse) return auth;
  try {
    const { id } = await context.params;
    const body = await request.json();

    if (!canCreateOrEditTasks(auth.role)) {
      const keys = Object.keys(body ?? {});
      if (
        typeof body?.statusId !== "string" ||
        keys.some((key) => !VIEWER_FIELDS.has(key))
      ) {
        return NextResponse.json(
          { error: "Viewer แก้ไขได้เฉพาะสถานะของงานตัวเอง", code: "forbidden" },
          { status: 403 },
        );
      }
      const current = (await getTaskById(id)) as Task | null;
      if (!current) {
        return NextResponse.json({ error: "Task not found" }, { status: 404 });
      }
      const statuses = (await listStatuses()) as Status[];
      const nextStatusName =
        statuses.find((status) => status.id === body.statusId)?.name ?? "";
      const denied = statusChangeDeniedReason(auth.role, {
        ownTask: isOwnTask(current, auth.id),
        nextStatusName,
      });
      if (denied) {
        return NextResponse.json(
          { error: denied, code: "forbidden" },
          { status: 403 },
        );
      }
    }

    const task = await updateTask(id, {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.remarks !== undefined ? { remarks: body.remarks } : {}),
      ...(body.taskType !== undefined ? { taskType: body.taskType } : {}),
      ...(body.taskTypes !== undefined
        ? {
            taskTypes: Array.isArray(body.taskTypes) ? body.taskTypes : [],
          }
        : {}),
      ...(body.startDate !== undefined
        ? { startDate: body.startDate ? body.startDate : null }
        : {}),
      ...(body.endDate !== undefined
        ? { endDate: body.endDate ? body.endDate : null }
        : {}),
      ...(body.uatDate !== undefined
        ? { uatDate: body.uatDate ? body.uatDate : null }
        : {}),
      ...(body.prdDate !== undefined
        ? { prdDate: body.prdDate ? body.prdDate : null }
        : {}),
      ...(body.priorityId !== undefined ? { priorityId: body.priorityId } : {}),
      ...(body.statusId !== undefined ? { statusId: body.statusId } : {}),
      ...(body.assigneeId !== undefined
        ? { assigneeId: body.assigneeId || null }
        : {}),
      ...(body.assigneeIds !== undefined
        ? {
            assigneeIds: Array.isArray(body.assigneeIds)
              ? body.assigneeIds
              : [],
          }
        : {}),
      ...(body.ownerId !== undefined
        ? { ownerId: body.ownerId ? body.ownerId : null }
        : {}),
      ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
      ...(body.postReleaseReason !== undefined
        ? {
            postReleaseReason:
              typeof body.postReleaseReason === "string"
                ? body.postReleaseReason
                : null,
          }
        : {}),
    });

    return NextResponse.json(task);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to update task";
    const status =
      message.includes("เหตุผล") ||
      message.includes("Modify") ||
      message.includes("HOLD")
        ? 400
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const auth = await requireMember(request, "administrator");
  if (auth instanceof NextResponse) return auth;
  try {
    const { id } = await context.params;
    await deleteTask(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to delete task" },
      { status: 500 },
    );
  }
}
