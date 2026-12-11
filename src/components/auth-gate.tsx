"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  readMemberSession,
  writeMemberSession,
  type MemberSession,
} from "@/lib/current-member";

// Checked once per page load; later client-side navigations reuse the result.
let verifiedThisLoad = false;

let fetchWatched = false;

/** Any API call that comes back "unauthenticated" sends the user to sign in again. */
function watchForExpiredSession() {
  if (fetchWatched || typeof window === "undefined") return;
  fetchWatched = true;
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (...args) => {
    const response = await originalFetch(...args);
    if (response.status === 401) {
      const body = (await response
        .clone()
        .json()
        .catch(() => null)) as { code?: string } | null;
      if (body?.code === "unauthenticated" && readMemberSession()) {
        writeMemberSession(null);
        const next = encodeURIComponent(
          window.location.pathname + window.location.search,
        );
        window.location.assign(
          new URL(`/signin?next=${next}`, window.location.origin).href,
        );
      }
    }
    return response;
  };
}

export function AuthGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(() => verifiedThisLoad);

  useEffect(() => {
    watchForExpiredSession();
    if (verifiedThisLoad) return;
    let cancelled = false;
    const toSignIn = () => {
      const next = encodeURIComponent(pathname || "/projects");
      router.replace(`/signin?next=${next}`);
    };
    if (!readMemberSession()) {
      toSignIn();
      return;
    }
    // The server cookie is the real session; local storage only caches it.
    void fetch("/api/auth/me")
      .then(async (response) => {
        if (cancelled) return;
        if (!response.ok) {
          writeMemberSession(null);
          toSignIn();
          return;
        }
        const member = (await response.json()) as MemberSession;
        const local = readMemberSession();
        if (local?.role !== member.role || local?.nickname !== member.nickname) {
          writeMemberSession(member);
        }
        verifiedThisLoad = true;
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [router, pathname]);

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-slate-500">
        กำลังเข้าสู่ระบบ...
      </div>
    );
  }

  return <>{children}</>;
}
