import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import { getDatabaseMode } from "@/lib/db-config";
import { listTeamMembers } from "@/lib/db";
import { prisma } from "@/lib/prisma";
import { parseMemberRole, type MemberRole } from "@/lib/roles";
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  createSessionToken,
  verifySessionToken,
} from "@/lib/session-token";
import type { TeamMember } from "@/lib/types";

const scrypt = promisify(scryptCallback) as (
  password: string,
  salt: Buffer,
  keylen: number,
) => Promise<Buffer>;

export const PIN_LENGTH = 6;
export const MAX_PIN_ATTEMPTS = 3;
export const PIN_LOCK_MINUTES = 15;

/** PINs live in SQLite; Excel / Sheets modes keep employee-ID-only sign-in. */
export function pinSignInEnabled() {
  return getDatabaseMode() === "sqlite";
}

export function isValidPin(pin: unknown): pin is string {
  return typeof pin === "string" && /^\d{6}$/.test(pin);
}

/** Rejects PINs that are trivial to guess (all same digit, straight runs). */
export function weakPinReason(pin: string): string | null {
  if (/^(\d)\1{5}$/.test(pin)) return "PIN ห้ามเป็นเลขซ้ำกันทั้งหมด";
  if ("0123456789".includes(pin) || "9876543210".includes(pin)) {
    return "PIN ห้ามเป็นเลขเรียงกัน";
  }
  return null;
}

export async function hashPin(pin: string) {
  const salt = randomBytes(16);
  const hash = await scrypt(pin, salt, 32);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function verifyPin(pin: string, stored: string) {
  const [scheme, saltB64, hashB64] = stored.split("$");
  if (scheme !== "scrypt" || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, "base64");
  const actual = await scrypt(pin, Buffer.from(saltB64, "base64"), expected.length);
  return timingSafeEqual(expected, actual);
}

export function getCredential(memberId: string) {
  return prisma.memberCredential.findUnique({ where: { memberId } });
}

export type SessionMember = Pick<
  TeamMember,
  "id" | "nickname" | "name" | "employeeId" | "color"
> & { role: MemberRole };

function toSessionMember(member: TeamMember): SessionMember {
  return {
    id: member.id,
    nickname: member.nickname,
    name: member.name,
    employeeId: member.employeeId,
    role: parseMemberRole(member.role),
    color: member.color,
  };
}

function readCookie(request: Request, name: string) {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

/** The signed-in member for this request, re-read so role changes apply at once. */
export async function getSessionMember(
  request: Request,
): Promise<SessionMember | null> {
  const payload = verifySessionToken(readCookie(request, SESSION_COOKIE));
  if (!payload) return null;

  const members = (await listTeamMembers()) as TeamMember[];
  const member = members.find((item) => item.id === payload.sub);
  if (!member || member.isActive === false) return null;

  if (pinSignInEnabled()) {
    const credential = await getCredential(member.id);
    if (!credential || credential.sessionVersion !== payload.sv) return null;
  }
  return toSessionMember(member);
}

const ROLE_RANK: Record<MemberRole, number> = {
  viewer: 0,
  member: 1,
  administrator: 2,
};

/**
 * Route guard. Returns the member, or a 401/403 response to return as is:
 *   const auth = await requireMember(request, "member");
 *   if (auth instanceof NextResponse) return auth;
 */
export async function requireMember(
  request: Request,
  minimumRole: MemberRole = "viewer",
): Promise<SessionMember | NextResponse> {
  const member = await getSessionMember(request);
  if (!member) {
    return NextResponse.json(
      { error: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่", code: "unauthenticated" },
      { status: 401 },
    );
  }
  if (ROLE_RANK[member.role] < ROLE_RANK[minimumRole]) {
    return NextResponse.json(
      { error: "สิทธิของคุณทำรายการนี้ไม่ได้", code: "forbidden" },
      { status: 403 },
    );
  }
  return member;
}

export function sessionResponse(member: TeamMember, sessionVersion: number) {
  const response = NextResponse.json(toSessionMember(member));
  response.cookies.set(SESSION_COOKIE, createSessionToken(member.id, sessionVersion), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return response;
}

export function clearSessionCookie(response: NextResponse) {
  response.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  return response;
}
