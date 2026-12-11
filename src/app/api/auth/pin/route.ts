import { NextResponse } from "next/server";
import {
  getCredential,
  hashPin,
  isValidPin,
  pinSignInEnabled,
  sessionResponse,
  weakPinReason,
} from "@/lib/auth";
import { findTeamMemberByEmployeeId } from "@/lib/db";
import { prisma } from "@/lib/prisma";
import type { TeamMember } from "@/lib/types";

/** First-time PIN setup: only allowed while the member has no PIN yet. */
export async function POST(request: Request) {
  try {
    if (!pinSignInEnabled()) {
      return NextResponse.json(
        { error: "โหมดฐานข้อมูลนี้ยังไม่รองรับ PIN" },
        { status: 400 },
      );
    }
    const body = await request.json();
    const employeeId =
      typeof body.employeeId === "string" ? body.employeeId.trim() : "";
    const pin = body.pin;
    if (!employeeId || !isValidPin(pin)) {
      return NextResponse.json(
        { error: "PIN ต้องเป็นตัวเลข 6 หลัก" },
        { status: 400 },
      );
    }
    if (body.confirmPin !== pin) {
      return NextResponse.json(
        { error: "PIN ทั้งสองช่องไม่ตรงกัน", code: "mismatch" },
        { status: 400 },
      );
    }
    const weak = weakPinReason(pin);
    if (weak) {
      return NextResponse.json({ error: weak, code: "weak" }, { status: 400 });
    }

    const member = (await findTeamMemberByEmployeeId(
      employeeId,
    )) as TeamMember | null;
    if (!member) {
      return NextResponse.json(
        { error: "ไม่พบเลขพนักงานนี้ในทีม หรือยังไม่ได้ลงทะเบียน" },
        { status: 404 },
      );
    }
    if (await getCredential(member.id)) {
      return NextResponse.json(
        { error: "บัญชีนี้ตั้ง PIN แล้ว ถ้าลืม PIN ให้ Admin รีเซ็ตให้", code: "exists" },
        { status: 409 },
      );
    }

    const credential = await prisma.memberCredential.create({
      data: { memberId: member.id, pinHash: await hashPin(pin) },
    });
    return sessionResponse(member, credential.sessionVersion);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "ตั้ง PIN ไม่สำเร็จ" },
      { status: 500 },
    );
  }
}
