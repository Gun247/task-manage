import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session-token";

/**
 * Every API call except sign-in needs a valid session cookie.
 * This only checks the signature; routes check the role (see requireMember).
 */
export function proxy(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (verifySessionToken(token)) return NextResponse.next();
  return NextResponse.json(
    { error: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่", code: "unauthenticated" },
    { status: 401 },
  );
}

export const config = {
  matcher: ["/api/((?!auth/).*)"],
};
