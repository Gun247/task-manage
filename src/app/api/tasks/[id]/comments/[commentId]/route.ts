import { requireMember } from "@/lib/auth";
import { NextResponse } from "next/server";
import { deleteTaskComment } from "@/lib/db";

type RouteContext = { params: Promise<{ id: string; commentId: string }> };

export async function DELETE(request: Request, context: RouteContext) {
  const auth = await requireMember(request);
  if (auth instanceof NextResponse) return auth;
  try {
    const { commentId } = await context.params;
    await deleteTaskComment(commentId);
    return NextResponse.json({ success: true });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to delete comment";
    const status = message.includes("Prisma") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
