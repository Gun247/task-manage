"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatedNumber } from "@/components/ui/animated-number";
import Link from "next/link";
import {
  Check,
  KeyRound,
  Minus,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import { GlassPanel, PageHeader, PageMain } from "@/components/page-layout";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/input";
import { LoadingCard } from "@/components/ui/loading";
import {
  readMemberSession,
  writeMemberSession,
  type MemberSession,
} from "@/lib/current-member";
import { fetchJsonArray } from "@/lib/fetch-json";
import {
  MEMBER_ROLES,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  ROLE_PERMISSION_MATRIX,
  canManageProjects,
  parseMemberRole,
  type MemberRole,
} from "@/lib/roles";
import type { TeamMember } from "@/lib/types";
import { cn } from "@/lib/utils";

const AVATAR_COLORS = [
  "#6BB82A",
  "#2563EB",
  "#7C3AED",
  "#DC2626",
  "#EA580C",
  "#0D9488",
  "#DB2777",
  "#475569",
];

const ROLE_BADGE_STYLES: Record<MemberRole, string> = {
  administrator: "bg-violet-50 text-violet-700 ring-violet-200/80",
  member: "bg-sky-50 text-sky-700 ring-sky-200/80",
  viewer: "bg-slate-100 text-slate-600 ring-slate-200/80",
};

function memberInitials(nickname: string) {
  const parts = nickname.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

type MemberFormState = {
  id: string | null;
  nickname: string;
  name: string;
  employeeId: string;
  email: string;
  role: MemberRole;
  color: string;
};

const EMPTY_FORM: MemberFormState = {
  id: null,
  nickname: "",
  name: "",
  employeeId: "",
  email: "",
  role: "member",
  color: AVATAR_COLORS[0],
};

export default function PermissionsPage() {
  const [session, setSession] = useState<MemberSession | null>(null);
  const [sessionReady, setSessionReady] = useState(false);

  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"" | MemberRole>("");
  const [statusFilter, setStatusFilter] = useState<"" | "active" | "inactive">(
    "",
  );
  const [savingId, setSavingId] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<MemberFormState>(EMPTY_FORM);
  const [formSaving, setFormSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [pendingDelete, setPendingDelete] = useState<TeamMember | null>(null);
  /** memberId → lockedUntil (ISO) or null; missing key = no PIN set yet. */
  const [pinStatus, setPinStatus] = useState<Map<string, string | null>>(
    new Map(),
  );
  const [pendingPinReset, setPendingPinReset] = useState<TeamMember | null>(
    null,
  );
  const [resettingPin, setResettingPin] = useState(false);
  const [deleting, setDeleting] = useState(false);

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

  const isAdmin = session ? canManageProjects(session.role) : false;

  const loadMembers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [data, pins] = await Promise.all([
        fetchJsonArray<TeamMember>("/api/team-members"),
        fetchJsonArray<{ memberId: string; lockedUntil: string | null }>(
          "/api/team-members/pin-status",
        ).catch(() => []),
      ]);
      setMembers(data);
      setPinStatus(new Map(pins.map((row) => [row.memberId, row.lockedUntil])));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "ไม่สามารถโหลดรายชื่อสมาชิกได้",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (sessionReady && isAdmin) {
      void loadMembers();
    } else if (sessionReady) {
      setLoading(false);
    }
  }, [sessionReady, isAdmin, loadMembers]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 3500);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const activeAdminCount = useMemo(
    () =>
      members.filter(
        (m) => m.isActive && parseMemberRole(m.role) === "administrator",
      ).length,
    [members],
  );

  const counts = useMemo(() => {
    let admin = 0;
    let member = 0;
    let viewer = 0;
    let inactive = 0;
    for (const item of members) {
      if (!item.isActive) inactive += 1;
      const r = parseMemberRole(item.role);
      if (r === "administrator") admin += 1;
      else if (r === "viewer") viewer += 1;
      else member += 1;
    }
    return { total: members.length, admin, member, viewer, inactive };
  }, [members]);

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (roleFilter && parseMemberRole(m.role) !== roleFilter) return false;
      if (statusFilter === "active" && !m.isActive) return false;
      if (statusFilter === "inactive" && m.isActive) return false;
      if (!q) return true;
      return (
        m.nickname.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.employeeId.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q)
      );
    });
  }, [members, search, roleFilter, statusFilter]);

  function isLastActiveAdmin(member: TeamMember) {
    return (
      member.isActive &&
      parseMemberRole(member.role) === "administrator" &&
      activeAdminCount <= 1
    );
  }

  function syncSessionIfSelf(updated: TeamMember) {
    if (session && updated.id === session.id) {
      writeMemberSession({
        id: updated.id,
        nickname: updated.nickname,
        employeeId: updated.employeeId,
        role: parseMemberRole(updated.role),
        color: updated.color,
      });
    }
  }

  async function handleRoleChange(member: TeamMember, nextRole: MemberRole) {
    if (parseMemberRole(member.role) === nextRole) return;
    if (nextRole !== "administrator" && isLastActiveAdmin(member)) {
      setFeedback({
        tone: "error",
        text: "ต้องมี Administrator ที่ใช้งานอยู่อย่างน้อย 1 คน",
      });
      return;
    }

    setSavingId(member.id);
    try {
      const res = await fetch(`/api/team-members/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: nextRole }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "อัปเดตสิทธิไม่สำเร็จ");
      setMembers((prev) =>
        prev.map((item) => (item.id === member.id ? data : item)),
      );
      syncSessionIfSelf(data);
      setFeedback({
        tone: "success",
        text: `เปลี่ยนสิทธิของ ${member.nickname} เป็น ${ROLE_LABELS[nextRole]} แล้ว`,
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "อัปเดตสิทธิไม่สำเร็จ",
      });
    } finally {
      setSavingId(null);
    }
  }

  async function handleToggleActive(member: TeamMember) {
    const nextActive = !member.isActive;
    if (!nextActive && isLastActiveAdmin(member)) {
      setFeedback({
        tone: "error",
        text: "ไม่สามารถปิดการใช้งาน Administrator คนสุดท้ายได้",
      });
      return;
    }

    setSavingId(member.id);
    try {
      const res = await fetch(`/api/team-members/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: nextActive }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "อัปเดตสถานะไม่สำเร็จ");
      setMembers((prev) =>
        prev.map((item) => (item.id === member.id ? data : item)),
      );
      setFeedback({
        tone: "success",
        text: nextActive
          ? `เปิดใช้งาน ${member.nickname} แล้ว`
          : `ปิดใช้งาน ${member.nickname} แล้ว`,
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "อัปเดตสถานะไม่สำเร็จ",
      });
    } finally {
      setSavingId(null);
    }
  }

  function openCreateDialog() {
    setForm({
      ...EMPTY_FORM,
      color: AVATAR_COLORS[members.length % AVATAR_COLORS.length],
    });
    setFormError(null);
    setFormOpen(true);
  }

  function openEditDialog(member: TeamMember) {
    setForm({
      id: member.id,
      nickname: member.nickname,
      name: member.name,
      employeeId: member.employeeId,
      email: member.email,
      role: parseMemberRole(member.role),
      color: member.color || AVATAR_COLORS[0],
    });
    setFormError(null);
    setFormOpen(true);
  }

  async function handleSubmitForm(event: React.FormEvent) {
    event.preventDefault();
    const nickname = form.nickname.trim();
    if (!nickname) {
      setFormError("กรุณาระบุชื่อเล่น");
      return;
    }

    const editingTarget = form.id
      ? members.find((m) => m.id === form.id)
      : null;
    if (
      editingTarget &&
      form.role !== "administrator" &&
      isLastActiveAdmin(editingTarget)
    ) {
      setFormError("ต้องมี Administrator ที่ใช้งานอยู่อย่างน้อย 1 คน");
      return;
    }

    setFormSaving(true);
    setFormError(null);
    try {
      const url = form.id
        ? `/api/team-members/${form.id}`
        : "/api/team-members";
      const method = form.id ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nickname,
          name: form.name.trim(),
          employeeId: form.employeeId.trim(),
          email: form.email.trim(),
          role: form.role,
          color: form.color,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "บันทึกข้อมูลไม่สำเร็จ");

      if (form.id) {
        setMembers((prev) =>
          prev.map((item) => (item.id === form.id ? data : item)),
        );
        syncSessionIfSelf(data);
        setFeedback({
          tone: "success",
          text: `อัปเดตข้อมูล ${data.nickname} แล้ว`,
        });
      } else {
        setMembers((prev) => [...prev, data]);
        setFeedback({
          tone: "success",
          text: `เพิ่มสมาชิก ${data.nickname} แล้ว`,
        });
      }
      setFormOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "บันทึกข้อมูลไม่สำเร็จ",
      );
    } finally {
      setFormSaving(false);
    }
  }

  /** Preset colors plus custom ones members already use, so they can be reused. */
  const colorChoices = useMemo(() => {
    const seen = new Set(AVATAR_COLORS.map((c) => c.toLowerCase()));
    const extra: string[] = [];
    for (const member of members) {
      const c = (member.color || "").trim();
      if (/^#[0-9a-f]{6}$/i.test(c) && !seen.has(c.toLowerCase())) {
        seen.add(c.toLowerCase());
        extra.push(c.toUpperCase());
      }
    }
    return [...AVATAR_COLORS, ...extra];
  }, [members]);
  const isCustomColor = !colorChoices.some(
    (c) => c.toLowerCase() === form.color.toLowerCase(),
  );

  async function handleConfirmPinReset() {
    if (!pendingPinReset) return;
    const target = pendingPinReset;
    setResettingPin(true);
    try {
      const res = await fetch(`/api/team-members/${target.id}/pin`, {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!res.ok) throw new Error(data?.error || "รีเซ็ต PIN ไม่สำเร็จ");
      setPinStatus((prev) => {
        const next = new Map(prev);
        next.delete(target.id);
        return next;
      });
      setFeedback({
        tone: "success",
        text: `รีเซ็ต PIN ของ ${target.nickname} แล้ว ให้เขาตั้ง PIN ใหม่ตอนเข้าสู่ระบบครั้งถัดไป`,
      });
      setPendingPinReset(null);
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "รีเซ็ต PIN ไม่สำเร็จ",
      });
    } finally {
      setResettingPin(false);
    }
  }

  async function handleConfirmDelete() {
    if (!pendingDelete) return;
    if (isLastActiveAdmin(pendingDelete)) {
      setFeedback({
        tone: "error",
        text: "ไม่สามารถลบ Administrator คนสุดท้ายได้",
      });
      setPendingDelete(null);
      return;
    }

    setDeleting(true);
    try {
      const res = await fetch(`/api/team-members/${pendingDelete.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "ลบสมาชิกไม่สำเร็จ");
      setMembers((prev) =>
        prev.filter((item) => item.id !== pendingDelete.id),
      );
      setFeedback({
        tone: "success",
        text: `ลบ ${pendingDelete.nickname} ออกจากระบบแล้ว`,
      });
      setPendingDelete(null);
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "ลบสมาชิกไม่สำเร็จ",
      });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <PageHeader
        icon={<ShieldCheck className="h-4 w-4" />}
        title="จัดการสิทธิ"
        description="กำหนดบทบาท (Role), รหัสพนักงาน และสถานะการใช้งานของสมาชิกในระบบ"
        actions={
          isAdmin ? (
            <Button
              type="button"
              className="h-9 rounded-xl px-3.5 shadow-sm"
              onClick={openCreateDialog}
            >
              <Plus className="h-4 w-4" />
              เพิ่มสมาชิก
            </Button>
          ) : undefined
        }
      />

      <PageMain className="space-y-4">
        {!sessionReady ? (
          <LoadingCard label="กำลังตรวจสอบสิทธิ..." />
        ) : !isAdmin ? (
          <GlassPanel className="mx-auto max-w-lg px-6 py-12 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-slate-900">
              เฉพาะผู้ดูแลระบบ (Administrator)
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">
              บัญชีของคุณไม่มีสิทธิเข้าถึงหน้าจัดการสิทธิสมาชิก
            </p>
            <div className="mt-5">
              <Button asChild variant="outline" className="rounded-xl">
                <Link href="/dashboard">กลับหน้า Dashboard</Link>
              </Button>
            </div>
          </GlassPanel>
        ) : (
          <>
            {feedback ? (
              <div
                className={cn(
                  "rounded-2xl border px-4 py-2.5 text-sm font-medium",
                  feedback.tone === "success"
                    ? "border-emerald-200 bg-emerald-50/90 text-emerald-800"
                    : "border-red-200 bg-red-50/90 text-red-700",
                )}
              >
                {feedback.text}
              </div>
            ) : null}

            {/* Summary cards */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <GlassPanel className="flex items-center gap-3 p-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                  <Users className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">สมาชิกทั้งหมด</p>
                  <p className="text-xl font-bold text-slate-900">
                    <AnimatedNumber value={counts.total} />
                  </p>
                </div>
              </GlassPanel>

              <GlassPanel className="flex items-center gap-3 p-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-700">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">Administrator</p>
                  <p className="text-xl font-bold text-slate-900">
                    <AnimatedNumber value={counts.admin} />
                  </p>
                </div>
              </GlassPanel>

              <GlassPanel className="flex items-center gap-3 p-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                  <UserCheck className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">Member</p>
                  <p className="text-xl font-bold text-slate-900">
                    <AnimatedNumber value={counts.member} />
                  </p>
                </div>
              </GlassPanel>

              <GlassPanel className="flex items-center gap-3 p-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                  <UserX className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">Viewer / ปิดใช้งาน</p>
                  <p className="text-xl font-bold text-slate-900">
                    <AnimatedNumber value={counts.viewer} />
                    {counts.inactive > 0 ? (
                      <span className="ml-1.5 text-xs font-medium text-slate-400">
                        ({counts.inactive} ปิด)
                      </span>
                    ) : null}
                  </p>
                </div>
              </GlassPanel>
            </div>

            {/* Filter toolbar */}
            <div className="rounded-2xl border border-slate-200/70 bg-slate-50/90 p-2.5 shadow-[0_8px_24px_rgba(15,23,42,0.04)] sm:p-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-0 flex-1 sm:min-w-[16rem]">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <Input
                    className="h-9 rounded-full border-0 bg-white py-0 pl-9 text-sm leading-9 shadow-sm ring-1 ring-slate-200/80"
                    placeholder="ค้นหาชื่อเล่น, ชื่อ, รหัสพนักงาน, อีเมล..."
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </div>
                <Select
                  className="h-9 w-full rounded-full border-0 bg-white py-0 pl-3.5 pr-8 text-sm leading-9 shadow-sm ring-1 ring-slate-200/80 sm:w-44"
                  value={roleFilter}
                  onChange={(event) =>
                    setRoleFilter(event.target.value as "" | MemberRole)
                  }
                >
                  <option value="">ทุก Role</option>
                  {MEMBER_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </Select>
                <Select
                  className="h-9 w-full rounded-full border-0 bg-white py-0 pl-3.5 pr-8 text-sm leading-9 shadow-sm ring-1 ring-slate-200/80 sm:w-40"
                  value={statusFilter}
                  onChange={(event) =>
                    setStatusFilter(
                      event.target.value as "" | "active" | "inactive",
                    )
                  }
                >
                  <option value="">ทุกสถานะ</option>
                  <option value="active">ใช้งานอยู่</option>
                  <option value="inactive">ปิดใช้งาน</option>
                </Select>
                <span className="inline-flex h-9 items-center rounded-full bg-white px-3 text-xs font-medium text-slate-600 shadow-sm ring-1 ring-slate-200/80">
                  {filteredMembers.length} คน
                </span>
              </div>
            </div>

            {/* Members table */}
            {error ? (
              <div className="rounded-2xl border border-red-200 bg-red-50/90 p-6 text-center text-sm text-red-700">
                {error}
                <div className="mt-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void loadMembers()}
                  >
                    ลองอีกครั้ง
                  </Button>
                </div>
              </div>
            ) : loading ? (
              <LoadingCard label="กำลังโหลดรายชื่อสมาชิก..." />
            ) : filteredMembers.length === 0 ? (
              <GlassPanel className="border-dashed px-6 py-14 text-center">
                <Users className="mx-auto h-9 w-9 text-slate-300" />
                <p className="mt-3 text-sm font-medium text-slate-700">
                  ไม่พบสมาชิกที่ตรงกับเงื่อนไข
                </p>
              </GlassPanel>
            ) : (
              <GlassPanel className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200/80 bg-slate-50/70 text-xs font-semibold text-slate-500">
                        <th className="px-4 py-3">สมาชิก</th>
                        <th className="px-4 py-3">รหัสพนักงาน</th>
                        <th className="px-4 py-3">Role / สิทธิ</th>
                        <th className="px-4 py-3">สถานะ</th>
                        <th className="px-4 py-3 text-right">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredMembers.map((member) => {
                        const role = parseMemberRole(member.role);
                        const isSelf = session?.id === member.id;
                        const isSaving = savingId === member.id;
                        const lockedLastAdmin = isLastActiveAdmin(member);

                        return (
                          <tr
                            key={member.id}
                            className={cn(
                              "transition hover:bg-slate-50/70",
                              !member.isActive && "opacity-60",
                            )}
                          >
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3">
                                <span
                                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white shadow-sm"
                                  style={{
                                    backgroundColor: member.color || "#6BB82A",
                                  }}
                                >
                                  {memberInitials(member.nickname)}
                                </span>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="truncate font-semibold text-slate-900">
                                      {member.nickname}
                                    </span>
                                    {isSelf ? (
                                      <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-caption font-medium text-slate-600">
                                        คุณ
                                      </span>
                                    ) : null}
                                  </div>
                                  <p className="truncate text-xs text-slate-500">
                                    {[member.name, member.email]
                                      .filter(Boolean)
                                      .join(" · ") || "—"}
                                  </p>
                                </div>
                              </div>
                            </td>

                            <td className="px-4 py-3 font-mono text-xs text-slate-700">
                              {member.employeeId ? (
                                <span className="rounded-lg bg-slate-100 px-2 py-1 font-medium">
                                  {member.employeeId}
                                </span>
                              ) : (
                                <span className="text-slate-400">ยังไม่ระบุ</span>
                              )}
                              {(() => {
                                if (!pinStatus.has(member.id)) {
                                  return (
                                    <p className="mt-1 font-sans text-[11px] text-slate-400">
                                      ยังไม่ตั้ง PIN
                                    </p>
                                  );
                                }
                                const lockedUntil = pinStatus.get(member.id);
                                if (!lockedUntil) return null;
                                return (
                                  <p className="mt-1 font-sans text-[11px] font-medium text-amber-700">
                                    ล็อกถึง{" "}
                                    {new Date(lockedUntil).toLocaleTimeString(
                                      "th-TH",
                                      { hour: "2-digit", minute: "2-digit" },
                                    )}{" "}
                                    น.
                                  </p>
                                );
                              })()}
                            </td>

                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <Select
                                  className={cn(
                                    "h-8 w-40 rounded-lg border-0 py-0 pl-2.5 pr-7 text-xs font-semibold ring-1 transition",
                                    ROLE_BADGE_STYLES[role],
                                  )}
                                  value={role}
                                  disabled={isSaving}
                                  aria-label={`เปลี่ยนสิทธิของ ${member.nickname}`}
                                  onChange={(event) =>
                                    void handleRoleChange(
                                      member,
                                      parseMemberRole(event.target.value),
                                    )
                                  }
                                >
                                  {MEMBER_ROLES.map((r) => (
                                    <option
                                      key={r}
                                      value={r}
                                      disabled={
                                        lockedLastAdmin && r !== "administrator"
                                      }
                                    >
                                      {ROLE_LABELS[r]}
                                    </option>
                                  ))}
                                </Select>
                                {isSaving ? (
                                  <span className="text-[11px] text-slate-400">
                                    กำลังบันทึก...
                                  </span>
                                ) : null}
                              </div>
                            </td>

                            <td className="px-4 py-3">
                              <button
                                type="button"
                                disabled={isSaving || lockedLastAdmin}
                                onClick={() => void handleToggleActive(member)}
                                title={
                                  lockedLastAdmin
                                    ? "ไม่สามารถปิด Administrator คนสุดท้ายได้"
                                    : member.isActive
                                      ? "คลิกเพื่อปิดใช้งาน"
                                      : "คลิกเพื่อเปิดใช้งาน"
                                }
                                className={cn(
                                  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 transition disabled:cursor-not-allowed disabled:opacity-60",
                                  member.isActive
                                    ? "bg-emerald-50 text-emerald-700 ring-emerald-200/80 hover:bg-emerald-100/70"
                                    : "bg-slate-100 text-slate-500 ring-slate-200/80 hover:bg-slate-200/70",
                                )}
                              >
                                <span
                                  className={cn(
                                    "h-1.5 w-1.5 rounded-full",
                                    member.isActive
                                      ? "bg-emerald-500"
                                      : "bg-slate-400",
                                  )}
                                />
                                {member.isActive ? "ใช้งานอยู่" : "ปิดใช้งาน"}
                              </button>
                            </td>

                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 w-8 rounded-lg p-0 text-slate-500 hover:text-slate-900"
                                  onClick={() => openEditDialog(member)}
                                  title="แก้ไขข้อมูล"
                                  aria-label={`แก้ไข ${member.nickname}`}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 w-8 rounded-lg p-0 text-slate-500 hover:text-slate-900 disabled:opacity-40"
                                  disabled={!pinStatus.has(member.id)}
                                  onClick={() => setPendingPinReset(member)}
                                  title={
                                    pinStatus.has(member.id)
                                      ? "รีเซ็ต PIN (ปลดล็อกด้วย)"
                                      : "ยังไม่ได้ตั้ง PIN"
                                  }
                                  aria-label={`รีเซ็ต PIN ของ ${member.nickname}`}
                                >
                                  <KeyRound className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 w-8 rounded-lg p-0 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                                  disabled={lockedLastAdmin || isSelf}
                                  onClick={() => setPendingDelete(member)}
                                  title={
                                    isSelf
                                      ? "ไม่สามารถลบบัญชีของตัวเองได้"
                                      : lockedLastAdmin
                                        ? "ไม่สามารถลบ Administrator คนสุดท้ายได้"
                                        : "ลบสมาชิก"
                                  }
                                  aria-label={`ลบ ${member.nickname}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </GlassPanel>
            )}

            {/* Role Permission Matrix */}
            <GlassPanel className="overflow-hidden">
              <div className="border-b border-slate-200/80 px-4 py-3">
                <h2 className="text-sm font-semibold text-slate-900">
                  ตารางเปรียบเทียบสิทธิแต่ละ Role
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  รายละเอียดสิทธิการทำงานของ Viewer, Member และ Administrator
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200/80 bg-slate-50/70 text-xs font-semibold text-slate-600">
                      <th className="px-4 py-2.5">ความสามารถ</th>
                      {MEMBER_ROLES.map((r) => (
                        <th key={r} className="w-32 px-4 py-2.5 text-center">
                          <span
                            className={cn(
                              "inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1",
                              ROLE_BADGE_STYLES[r],
                            )}
                          >
                            {ROLE_LABELS[r]}
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ROLE_PERMISSION_MATRIX.map((row) => (
                      <tr key={row.label} className="hover:bg-slate-50/50">
                        <td className="px-4 py-2.5 text-slate-700">
                          {row.label}
                        </td>
                        {MEMBER_ROLES.map((r) => {
                          const allowed = row[r];
                          return (
                            <td key={r} className="px-4 py-2.5 text-center">
                              {allowed ? (
                                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                                  <Check className="h-3.5 w-3.5" />
                                </span>
                              ) : (
                                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-100 text-slate-400">
                                  <Minus className="h-3.5 w-3.5" />
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="grid gap-2 border-t border-slate-100 bg-slate-50/50 px-4 py-3 text-xs text-slate-500 sm:grid-cols-3">
                {MEMBER_ROLES.map((r) => (
                  <div key={r}>
                    <span className="font-semibold text-slate-700">
                      {ROLE_LABELS[r]}:
                    </span>{" "}
                    {ROLE_DESCRIPTIONS[r]}
                  </div>
                ))}
              </div>
            </GlassPanel>
          </>
        )}
      </PageMain>

      {/* Create / Edit Member Dialog */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {form.id ? "แก้ไขข้อมูลสมาชิกและสิทธิ" : "เพิ่มสมาชิกใหม่"}
            </DialogTitle>
            <DialogDescription>
              ระบุรหัสพนักงานเพื่อให้สมาชิกสามารถเข้าสู่ระบบได้ตาม Role ที่กำหนด
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleSubmitForm(e)} className="space-y-3">
            {formError ? (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {formError}
              </div>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">
                  ชื่อเล่น <span className="text-red-500">*</span>
                </span>
                <Input
                  value={form.nickname}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, nickname: e.target.value }))
                  }
                  placeholder="เช่น Gun"
                  required
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">
                  รหัสพนักงาน
                </span>
                <Input
                  value={form.employeeId}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, employeeId: e.target.value }))
                  }
                  placeholder="เช่น 65357"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">
                ชื่อ-นามสกุล
              </span>
              <Input
                value={form.name}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="ชื่อเต็ม (ไม่บังคับ)"
              />
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">อีเมล</span>
                <Input
                  type="email"
                  value={form.email}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, email: e.target.value }))
                  }
                  placeholder="name@company.com"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">
                  Role / สิทธิ
                </span>
                <Select
                  value={form.role}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      role: parseMemberRole(e.target.value),
                    }))
                  }
                >
                  {MEMBER_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </Select>
              </label>
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-medium text-slate-700">
                สีอวาตาร์
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {colorChoices.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, color: c }))}
                    className={cn(
                      "h-7 w-7 rounded-full transition",
                      form.color.toLowerCase() === c.toLowerCase()
                        ? "scale-110 ring-2 ring-slate-900 ring-offset-2"
                        : "hover:scale-105",
                    )}
                    style={{ backgroundColor: c }}
                    aria-label={`เลือกสี ${c}`}
                    aria-pressed={form.color.toLowerCase() === c.toLowerCase()}
                  />
                ))}
                <label
                  className={cn(
                    "relative flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-white transition hover:scale-105 focus-within:ring-2 focus-within:ring-primary/40 focus-within:ring-offset-2",
                    isCustomColor && "scale-110 ring-2 ring-slate-900 ring-offset-2",
                  )}
                  style={{
                    background: isCustomColor
                      ? form.color
                      : "conic-gradient(#ef4444, #f59e0b, #22c55e, #06b6d4, #6366f1, #d946ef, #ef4444)",
                  }}
                  title="เลือกสีอื่นเอง"
                >
                  <Plus className="h-3.5 w-3.5 drop-shadow" aria-hidden />
                  <input
                    type="color"
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    value={/^#[0-9a-f]{6}$/i.test(form.color) ? form.color : "#6bb82a"}
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, color: event.target.value.toUpperCase() }))
                    }
                    aria-label="เลือกสีอื่นเอง"
                  />
                </label>
                <span className="font-mono text-[11px] text-slate-500">
                  {form.color.toUpperCase()}
                </span>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="rounded-xl"
                onClick={() => setFormOpen(false)}
                disabled={formSaving}
              >
                ยกเลิก
              </Button>
              <Button type="submit" className="rounded-xl" disabled={formSaving}>
                {formSaving ? "กำลังบันทึก..." : "บันทึก"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={pendingPinReset !== null}
        onOpenChange={(open) => {
          if (!open) setPendingPinReset(null);
        }}
        title={`รีเซ็ต PIN ของ "${pendingPinReset?.nickname ?? ""}"?`}
        description="PIN เดิมใช้ไม่ได้ทันที และทุกอุปกรณ์ที่เข้าสู่ระบบอยู่จะถูกออกจากระบบ เขาจะตั้ง PIN ใหม่เองตอนเข้าสู่ระบบครั้งถัดไป"
        confirmLabel="รีเซ็ต PIN"
        loading={resettingPin}
        onConfirm={() => void handleConfirmPinReset()}
      />

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title={`ลบสมาชิก "${pendingDelete?.nickname ?? ""}"?`}
        description="สมาชิกนี้จะไม่สามารถเข้าสู่ระบบได้อีก หากต้องการพักการใช้งานชั่วคราวแนะนำให้กดปิดใช้งานแทน"
        confirmLabel="ลบสมาชิก"
        destructive
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
      />
    </>
  );
}
