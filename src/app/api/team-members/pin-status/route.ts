import { NextResponse } from "next/server";
import { pinSignInEnabled, requireMember } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/** Admin view: which members have set a PIN, and who is locked out. */
export async function GET(request: Request) {
  const auth = await requireMember(request, "administrator");
  if (auth instanceof NextResponse) return auth;
  if (!pinSignInEnabled()) return NextResponse.json([]);
  const now = new Date();
  const rows = await prisma.memberCredential.findMany({
    select: { memberId: true, lockedUntil: true },
  });
  return NextResponse.json(
    rows.map((row) => ({
      memberId: row.memberId,
      lockedUntil:
        row.lockedUntil && row.lockedUntil > now
          ? row.lockedUntil.toISOString()
          : null,
    })),
  );
}
