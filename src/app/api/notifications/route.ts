import { requireMember } from "@/lib/auth";
import { NextResponse } from "next/server";
import {
  listNotifications,
  markAllNotificationsRead,
} from "@/lib/db";

export async function GET(request: Request) {
  const auth = await requireMember(request);
  if (auth instanceof NextResponse) return auth;
  try {
    // Only the signed-in member's own notifications.
    const teamMemberId = auth.id;
    if (!teamMemberId) {
      return NextResponse.json(
        { error: "teamMemberId is required" },
        { status: 400 },
      );
    }
    const notifications = await listNotifications(teamMemberId);
    return NextResponse.json(notifications);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load notifications";
    const status = message.includes("Prisma") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireMember(request);
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await request.json();
    const teamMemberId = auth.id;
    if (!teamMemberId) {
      return NextResponse.json(
        { error: "teamMemberId is required" },
        { status: 400 },
      );
    }
    if (body.markAllRead) {
      await markAllNotificationsRead(teamMemberId);
      return NextResponse.json({ success: true });
    }
    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to update notifications";
    const status = message.includes("Prisma") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
