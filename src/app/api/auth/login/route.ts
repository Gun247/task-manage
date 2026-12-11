import { NextResponse } from "next/server";
import {
  MAX_PIN_ATTEMPTS,
  PIN_LOCK_MINUTES,
  getCredential,
  pinSignInEnabled,
  sessionResponse,
  verifyPin,
} from "@/lib/auth";
import { findTeamMemberByEmployeeId } from "@/lib/db";
import { prisma } from "@/lib/prisma";
import type { TeamMember } from "@/lib/types";

/**
 * Step 1: { employeeId }        → { step: "pin" } or { step: "setup-pin" }
 * Step 2: { employeeId, pin }   → member + session cookie
 * 3 wrong PINs lock the account for 15 minutes.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const employeeId =
      typeof body.employeeId === "string" ? body.employeeId.trim() : "";
    const pin = typeof body.pin === "string" ? body.pin.trim() : "";
    if (!employeeId) {
      return NextResponse.json(
        { error: "กรุณากรอกเลขพนักงาน" },
        { status: 400 },
      );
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

    if (!pinSignInEnabled()) {
      return sessionResponse(member, 0);
    }

    const credential = await getCredential(member.id);
    if (!credential) {
      return NextResponse.json({ step: "setup-pin", nickname: member.nickname });
    }

    const now = new Date();
    if (credential.lockedUntil && credential.lockedUntil > now) {
      return NextResponse.json(
        {
          error: `กรอก PIN ผิด ${MAX_PIN_ATTEMPTS} ครั้ง บัญชีถูกล็อกชั่วคราว`,
          code: "locked",
          lockedUntil: credential.lockedUntil.toISOString(),
        },
        { status: 423 },
      );
    }

    if (!pin) {
      return NextResponse.json({ step: "pin", nickname: member.nickname });
    }

    if (!(await verifyPin(pin, credential.pinHash))) {
      const failed = credential.failedCount + 1;
      if (failed >= MAX_PIN_ATTEMPTS) {
        const lockedUntil = new Date(now.getTime() + PIN_LOCK_MINUTES * 60_000);
        await prisma.memberCredential.update({
          where: { memberId: member.id },
          data: { failedCount: 0, lockedUntil },
        });
        return NextResponse.json(
          {
            error: `กรอก PIN ผิด ${MAX_PIN_ATTEMPTS} ครั้ง บัญชีถูกล็อกชั่วคราว`,
            code: "locked",
            lockedUntil: lockedUntil.toISOString(),
          },
          { status: 423 },
        );
      }
      await prisma.memberCredential.update({
        where: { memberId: member.id },
        data: { failedCount: failed },
      });
      return NextResponse.json(
        {
          error: "PIN ไม่ถูกต้อง",
          code: "wrong-pin",
          attemptsLeft: MAX_PIN_ATTEMPTS - failed,
        },
        { status: 401 },
      );
    }

    await prisma.memberCredential.update({
      where: { memberId: member.id },
      data: { failedCount: 0, lockedUntil: null },
    });
    return sessionResponse(member, credential.sessionVersion);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "เข้าสู่ระบบไม่สำเร็จ" },
      { status: 500 },
    );
  }
}
