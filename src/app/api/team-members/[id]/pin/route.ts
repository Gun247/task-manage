import { NextResponse } from "next/server";
import { pinSignInEnabled, requireMember } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

type RouteContext = { params: Promise<{ id: string }> };

/** Admin resets a member's PIN: they set a new one at next sign-in. Also clears a lock. */
export async function DELETE(request: Request, context: RouteContext) {
  const auth = await requireMember(request, "administrator");
  if (auth instanceof NextResponse) return auth;
  if (!pinSignInEnabled()) {
    return NextResponse.json(
      { error: "โหมดฐานข้อมูลนี้ยังไม่รองรับ PIN" },
      { status: 400 },
    );
  }
  const { id } = await context.params;
  await prisma.memberCredential.deleteMany({ where: { memberId: id } });
  return NextResponse.json({ ok: true });
}
