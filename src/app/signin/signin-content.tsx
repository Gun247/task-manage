"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { FolderKanban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { LoadingButtonContent } from "@/components/ui/loading";
import {
  readMemberSession,
  writeMemberSession,
  type MemberSession,
} from "@/lib/current-member";

type Step = "employee" | "pin" | "setup";

type LoginResponse = Partial<MemberSession> & {
  step?: "pin" | "setup-pin";
  nickname?: string;
  error?: string;
  code?: string;
  attemptsLeft?: number;
  lockedUntil?: string;
};

function formatClock(iso: string) {
  return new Date(iso).toLocaleTimeString("th-TH", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

const PIN_INPUT_PROPS = {
  type: "password",
  inputMode: "numeric",
  pattern: "[0-9]*",
  maxLength: 6,
  className: "mt-1.5 h-11 font-mono tracking-[0.5em]",
} as const;

function onlyDigits(value: string) {
  return value.replace(/\D/g, "").slice(0, 6);
}

/** Where to go after sign-in: the requested page, else missions for Viewers. */
function landingPath(nextParam: string | null, role: string | undefined) {
  if (nextParam && nextParam.startsWith("/")) return nextParam;
  return role === "viewer" ? "/missions" : "/projects";
}

export function SignInPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextParam = searchParams.get("next");
  const [step, setStep] = useState<Step>("employee");
  const [employeeId, setEmployeeId] = useState("");
  const [nickname, setNickname] = useState("");
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let cancelled = false;
    // A valid server session skips the form; a stale local one is dropped.
    void fetch("/api/auth/me")
      .then(async (response) => {
        if (cancelled) return;
        if (response.ok) {
          const member = (await response.json()) as MemberSession;
          writeMemberSession(member);
          router.replace(landingPath(nextParam, member.role));
          return;
        }
        if (readMemberSession()) writeMemberSession(null);
        setChecking(false);
      })
      .catch(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [router, nextParam]);

  function finishSignIn(data: LoginResponse) {
    writeMemberSession({
      id: data.id ?? "",
      nickname: data.nickname ?? "",
      employeeId: data.employeeId ?? "",
      role: data.role ?? "viewer",
      color: data.color ?? "#6BB82A",
    });
    router.replace(landingPath(nextParam, data.role));
  }

  function backToEmployee() {
    setStep("employee");
    setPin("");
    setConfirmPin("");
    setError(null);
    setLockedUntil(null);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = employeeId.trim();
    if (!trimmed || loading) return;
    if (step === "setup" && pin !== confirmPin) {
      setError("PIN ทั้งสองช่องไม่ตรงกัน");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const response =
        step === "setup"
          ? await fetch("/api/auth/pin", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ employeeId: trimmed, pin, confirmPin }),
            })
          : await fetch("/api/auth/login", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(
                step === "pin" ? { employeeId: trimmed, pin } : { employeeId: trimmed },
              ),
            });
      const data = (await response.json().catch(() => null)) as LoginResponse | null;

      if (response.status === 423 && data?.lockedUntil) {
        setStep("pin");
        setPin("");
        setLockedUntil(data.lockedUntil);
        return;
      }
      if (!response.ok || !data) {
        if (data?.code === "wrong-pin") setPin("");
        setError(
          data?.code === "wrong-pin" && data.attemptsLeft
            ? `PIN ไม่ถูกต้อง เหลืออีก ${data.attemptsLeft} ครั้งก่อนถูกล็อก 15 นาที`
            : (data?.error ?? "เข้าสู่ระบบไม่สำเร็จ"),
        );
        return;
      }
      if (data.step === "pin" || data.step === "setup-pin") {
        setNickname(data.nickname ?? "");
        setStep(data.step === "pin" ? "pin" : "setup");
        return;
      }
      if (data.id) finishSignIn(data);
    } finally {
      setLoading(false);
    }
  }

  const locked = Boolean(lockedUntil && new Date(lockedUntil) > new Date());
  const canSubmit =
    !loading &&
    Boolean(employeeId.trim()) &&
    (step === "employee" ||
      (step === "pin" && pin.length === 6 && !locked) ||
      (step === "setup" && pin.length === 6 && confirmPin.length === 6));

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--background,#E8F4FC)] text-sm text-slate-500">
        กำลังตรวจสอบเซสชัน...
      </div>
    );
  }

  return (
    <div className="relative flex min-h-svh items-center justify-center overflow-hidden bg-[linear-gradient(165deg,#e8f1ff_0%,#f5f8fc_38%,#eef8f1_100%)] px-4 py-10">
      <div
        className="pointer-events-none absolute inset-0 opacity-40"
        style={{
          backgroundImage:
            "radial-gradient(circle at 12% 18%, rgba(91,181,232,0.35), transparent 42%), radial-gradient(circle at 88% 12%, rgba(107,184,42,0.28), transparent 38%)",
        }}
      />

      <div className="relative w-full max-w-md">
        <Link
          href="/login"
          className="mb-6 inline-flex items-center gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary text-white shadow-sm">
            <FolderKanban className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <p className="text-base font-bold text-primary">TIM TaskManage</p>
          </div>
        </Link>

        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          เข้าสู่ระบบ
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          {step === "setup"
            ? "เข้าใช้ครั้งแรก ตั้ง PIN ของคุณก่อน"
            : "กรอกเลขพนักงานที่ Admin เพิ่มไว้ แล้วตามด้วย PIN 6 หลัก"}
        </p>

        <form
          onSubmit={handleSubmit}
          className="mt-6 rounded-2xl border border-slate-200/80 bg-white/95 p-6 shadow-[0_8px_24px_rgba(30,58,47,0.06)]"
        >
          {step === "employee" ? (
            <div>
              <Label htmlFor="employee-id">เลขพนักงาน</Label>
              <Input
                id="employee-id"
                autoFocus
                required
                autoComplete="username"
                className="mt-1.5 h-11"
                placeholder="กรอกเลขพนักงาน"
                value={employeeId}
                onChange={(event) => {
                  setEmployeeId(event.target.value);
                  setError(null);
                }}
              />
              {error ? (
                <p className="mt-2 text-xs text-red-600" role="alert">
                  {error}
                </p>
              ) : (
                <p className="mt-2 text-xs text-slate-500">
                  ยังไม่มีเลข? ขอให้ Administrator เพิ่มใน Settings → ทีม
                </p>
              )}
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">
                <span className="min-w-0 truncate text-slate-700">
                  {nickname ? `${nickname} · ` : ""}
                  <span className="font-mono">{employeeId.trim()}</span>
                </span>
                <button
                  type="button"
                  className="shrink-0 text-xs font-medium text-primary hover:underline"
                  onClick={backToEmployee}
                >
                  เปลี่ยน
                </button>
              </div>

              {step === "setup" ? (
                <>
                  <p className="mt-4 text-sm font-medium text-slate-900">
                    ตั้ง PIN 6 หลักสำหรับเข้าสู่ระบบครั้งต่อไป
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    ห้ามใช้เลขซ้ำกันทั้งหมดหรือเลขเรียง เช่น 111111, 123456
                  </p>
                  <Label htmlFor="new-pin" className="mt-4 block">
                    PIN ใหม่
                  </Label>
                  <Input
                    id="new-pin"
                    autoFocus
                    autoComplete="new-password"
                    {...PIN_INPUT_PROPS}
                    value={pin}
                    onChange={(event) => {
                      setPin(onlyDigits(event.target.value));
                      setError(null);
                    }}
                  />
                  <Label htmlFor="confirm-pin" className="mt-3 block">
                    ยืนยัน PIN
                  </Label>
                  <Input
                    id="confirm-pin"
                    autoComplete="new-password"
                    {...PIN_INPUT_PROPS}
                    value={confirmPin}
                    onChange={(event) => {
                      setConfirmPin(onlyDigits(event.target.value));
                      setError(null);
                    }}
                  />
                </>
              ) : (
                <>
                  <Label htmlFor="pin" className="mt-4 block">
                    PIN 6 หลัก
                  </Label>
                  <Input
                    id="pin"
                    autoFocus
                    autoComplete="current-password"
                    disabled={locked}
                    {...PIN_INPUT_PROPS}
                    value={pin}
                    onChange={(event) => {
                      setPin(onlyDigits(event.target.value));
                      setError(null);
                    }}
                  />
                  {!locked && !error ? (
                    <p className="mt-2 text-xs text-slate-500">
                      ลืม PIN? ขอให้ Administrator รีเซ็ตในหน้าจัดการสิทธิ
                    </p>
                  ) : null}
                </>
              )}

              {locked && lockedUntil ? (
                <p
                  className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800"
                  role="alert"
                >
                  กรอก PIN ผิด 3 ครั้ง บัญชีถูกล็อกถึง {formatClock(lockedUntil)} น.
                  ลองใหม่หลังเวลานั้น หรือขอให้ Administrator รีเซ็ต PIN
                </p>
              ) : error ? (
                <p className="mt-2 text-xs text-red-600" role="alert">
                  {error}
                </p>
              ) : null}
            </div>
          )}
          <Button
            type="submit"
            className="mt-5 h-11 w-full"
            disabled={!canSubmit}
          >
            <LoadingButtonContent
              loading={loading}
              loadingText="กำลังตรวจสอบ..."
            >
              {step === "employee"
                ? "ถัดไป"
                : step === "setup"
                  ? "ตั้ง PIN และเข้าสู่ระบบ"
                  : "เข้าสู่ระบบ"}
            </LoadingButtonContent>
          </Button>
        </form>

        <p className="mt-5 text-center text-xs text-slate-500">
          <Link
            href="/login"
            className="font-medium text-primary hover:underline"
          >
            ← ดูแนะนำผลิตภัณฑ์
          </Link>
        </p>
      </div>
    </div>
  );
}
