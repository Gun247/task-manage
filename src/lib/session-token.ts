import { createHmac, timingSafeEqual } from "node:crypto";

/** httpOnly cookie that carries the signed sign-in session. */
export const SESSION_COOKIE = "tim-session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

export type SessionPayload = {
  /** TeamMember id */
  sub: string;
  /** MemberCredential.sessionVersion at sign-in (0 = no PIN store) */
  sv: number;
  /** expiry, seconds since epoch */
  exp: number;
};

const DEV_FALLBACK_SECRET = "tim-dev-only-secret-change-me";

function getSecret() {
  const secret = process.env.AUTH_SECRET;
  if (secret && secret.length >= 16) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET is not set (needs at least 16 characters)");
  }
  return DEV_FALLBACK_SECRET;
}

function sign(data: string) {
  return createHmac("sha256", getSecret()).update(data).digest("base64url");
}

export function createSessionToken(memberId: string, sessionVersion: number) {
  const payload: SessionPayload = {
    sub: memberId,
    sv: sessionVersion,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

/** Checks the signature and expiry only; callers look the member up. */
export function verifySessionToken(
  token: string | undefined | null,
): SessionPayload | null {
  if (!token) return null;
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;
  const expected = Buffer.from(sign(body));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return null;
  }
  try {
    const payload = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8"),
    ) as Partial<SessionPayload>;
    if (
      typeof payload.sub !== "string" ||
      typeof payload.sv !== "number" ||
      typeof payload.exp !== "number" ||
      payload.exp * 1000 < Date.now()
    ) {
      return null;
    }
    return payload as SessionPayload;
  } catch {
    return null;
  }
}
