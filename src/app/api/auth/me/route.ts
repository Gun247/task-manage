import { NextResponse } from "next/server";
import { clearSessionCookie, getSessionMember } from "@/lib/auth";

export async function GET(request: Request) {
  const member = await getSessionMember(request);
  if (!member) {
    return clearSessionCookie(
      NextResponse.json({ error: "ยังไม่ได้เข้าสู่ระบบ" }, { status: 401 }),
    );
  }
  return NextResponse.json(member);
}
