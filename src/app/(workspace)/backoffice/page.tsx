"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Database,
  OctagonAlert,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { GlassPanel, PageHeader, PageMain } from "@/components/page-layout";
import { Button } from "@/components/ui/button";
import { LoadingCard } from "@/components/ui/loading";
import { readMemberSession, type MemberSession } from "@/lib/current-member";
import type { HealthCheck, HealthReport } from "@/lib/data-health";
import { fetchJson } from "@/lib/fetch-json";
import { canManageSettings } from "@/lib/roles";
import { cn } from "@/lib/utils";

/** Long lists stay readable; the rest is one click away. */
const ITEMS_PREVIEW = 8;

function formatCheckedAt(iso: string) {
  return new Date(iso).toLocaleString("th-TH", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function CheckRow({ check }: { check: HealthCheck }) {
  const [open, setOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const count = check.items.length;
  const passed = count === 0;
  const critical = check.severity === "critical";
  const visible = showAll ? check.items : check.items.slice(0, ITEMS_PREVIEW);
  const panelId = `check-${check.id}`;

  const Icon = passed ? CheckCircle2 : critical ? OctagonAlert : AlertTriangle;

  return (
    <li className="border-t border-slate-100 first:border-t-0">
      <button
        type="button"
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left disabled:cursor-default"
        aria-expanded={passed ? undefined : open}
        aria-controls={passed ? undefined : panelId}
        disabled={passed}
        onClick={() => setOpen((v) => !v)}
      >
        <span
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
            passed
              ? "bg-emerald-50 text-emerald-600"
              : critical
                ? "bg-red-50 text-red-600"
                : "bg-amber-50 text-amber-600",
          )}
        >
          <Icon className="h-[18px] w-[18px]" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-slate-900">
            {check.title}
          </span>
          <span className="block text-xs text-slate-500">
            {passed ? "ไม่พบปัญหา" : check.impact}
          </span>
        </span>
        {passed ? (
          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
            ผ่าน
          </span>
        ) : (
          <>
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1",
                critical
                  ? "bg-red-50 text-red-700 ring-red-200"
                  : "bg-amber-50 text-amber-800 ring-amber-200",
              )}
            >
              {count.toLocaleString("th-TH")} รายการ
            </span>
            <ChevronDown
              className={cn(
                "h-4 w-4 shrink-0 text-slate-400 transition-transform",
                open && "rotate-180",
              )}
              aria-hidden
            />
          </>
        )}
      </button>

      {!passed && open ? (
        <div id={panelId} className="px-4 pb-4 pl-16">
          <p className="mb-2 text-xs font-medium text-slate-600">
            วิธีแก้: {check.fix}
          </p>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200/80">
            {visible.map((item) => (
              <li
                key={item.id}
                className="flex items-center gap-3 bg-white px-3 py-2.5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-800">
                    {item.label}
                  </span>
                  <span className="block truncate text-xs text-slate-500">
                    {item.detail}
                  </span>
                </span>
                <Link
                  href={item.href}
                  className="shrink-0 text-xs font-semibold text-sky-700 hover:underline"
                >
                  ไปแก้ →
                </Link>
              </li>
            ))}
          </ul>
          {count > ITEMS_PREVIEW ? (
            <button
              type="button"
              className="mt-2 text-xs font-semibold text-sky-700 hover:underline"
              onClick={() => setShowAll((v) => !v)}
            >
              {showAll ? "แสดงน้อยลง" : `ดูทั้งหมด ${count} รายการ`}
            </button>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

export default function BackofficePage() {
  const [session, setSession] = useState<MemberSession | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [report, setReport] = useState<HealthReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => {
      setSession(readMemberSession());
      setSessionReady(true);
    };
    sync();
    window.addEventListener("fwf-current-member-changed", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("fwf-current-member-changed", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const isAdmin = session ? canManageSettings(session.role) : false;

  const fetchReport = useCallback(
    () =>
      fetchJson<HealthReport>("/api/data-health")
        .then((next) => {
          setReport(next);
          setError(null);
        })
        .catch((err: unknown) => {
          setError(err instanceof Error ? err.message : "ตรวจข้อมูลไม่สำเร็จ");
        })
        .finally(() => setLoading(false)),
    [],
  );

  useEffect(() => {
    if (sessionReady && isAdmin) void fetchReport();
  }, [sessionReady, isAdmin, fetchReport]);

  const load = () => {
    setLoading(true);
    void fetchReport();
  };

  const failing = report?.checks.filter((c) => c.items.length > 0) ?? [];
  const passing = report?.checks.filter((c) => c.items.length === 0) ?? [];
  // Critical first, then by how many rows need fixing.
  const ordered = [
    ...failing.sort(
      (a, b) =>
        Number(b.severity === "critical") - Number(a.severity === "critical") ||
        b.items.length - a.items.length,
    ),
    ...passing,
  ];

  return (
    <>
      <PageHeader
        icon={<Database className="h-4 w-4" />}
        title="Backoffice"
        description="ตรวจสุขภาพข้อมูลในระบบ · เฉพาะ Administrator"
        actions={
          isAdmin ? (
            <Button
              type="button"
              variant="outline"
              className="h-9 rounded-xl px-3.5"
              disabled={loading}
              onClick={load}
            >
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
              ตรวจอีกครั้ง
            </Button>
          ) : undefined
        }
      />

      <PageMain className="space-y-4">
        {!sessionReady ? (
          <LoadingCard label="กำลังตรวจสอบสิทธิ์..." />
        ) : !isAdmin ? (
          <GlassPanel className="mx-auto max-w-lg px-6 py-12 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-slate-900">
              เฉพาะผู้ดูแลระบบ (Administrator)
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">
              บัญชีของคุณไม่มีสิทธิ์เข้าถึง Backoffice
            </p>
            <div className="mt-5">
              <Button asChild variant="outline" className="rounded-xl">
                <Link href="/dashboard">กลับหน้า Dashboard</Link>
              </Button>
            </div>
          </GlassPanel>
        ) : loading && !report ? (
          <LoadingCard label="กำลังตรวจข้อมูล..." />
        ) : error ? (
          <GlassPanel className="mx-auto max-w-lg px-6 py-10 text-center">
            <h2 className="text-base font-semibold text-slate-900">
              ตรวจข้อมูลไม่สำเร็จ
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">{error}</p>
            <Button
              type="button"
              variant="outline"
              className="mt-5 rounded-xl"
              onClick={load}
            >
              ลองอีกครั้ง
            </Button>
          </GlassPanel>
        ) : report ? (
          <GlassPanel className="overflow-hidden">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 px-4 py-3.5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  ตรวจสุขภาพข้อมูล
                </h2>
                <p className="text-xs text-slate-500">
                  {failing.length === 0
                    ? `ผ่านทั้ง ${report.checks.length} ข้อ`
                    : `พบปัญหา ${failing.length} จาก ${report.checks.length} ข้อ`}
                  {` · task ${report.taskCount.toLocaleString("th-TH")} รายการ · สมาชิก ${report.memberCount} คน`}
                </p>
              </div>
              <p className="text-xs text-slate-400">
                ตรวจเมื่อ {formatCheckedAt(report.checkedAt)}
              </p>
            </div>
            <ul aria-busy={loading}>
              {ordered.map((check) => (
                <CheckRow key={check.id} check={check} />
              ))}
            </ul>
          </GlassPanel>
        ) : null}
      </PageMain>
    </>
  );
}
