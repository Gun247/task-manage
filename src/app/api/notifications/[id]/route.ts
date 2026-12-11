import { requireMember } from "@/lib/auth";
import { NextResponse } from "next/server";
import { markNotificationRead } from "@/lib/db";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireMember(request);
  if (auth instanceof NextResponse) return auth;
  try {
    const { id } = await context.params;
    await markNotificationRead(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to mark notification";
    const status = message.includes("Prisma") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
