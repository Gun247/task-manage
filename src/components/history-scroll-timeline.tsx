"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ScrollTimelineItem {
  id: string;
  taskName: string;
  projectName: string;
  projectColor: string;
  fromStatusName: string;
  toStatusName: string;
  toStatusColor: string;
  changedAt: string;
  dayLabel: string;
  isInitial: boolean;
  kind: "status" | "postRelease";
  postReleaseLabel?: string;
}

const MAX_TICKS = 42;

function formatShortTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = String((date.getFullYear() + 543) % 100).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

export function HistoryScrollTimeline({
  items,
  onSelect,
}: {
  items: ScrollTimelineItem[];
  onSelect?: (id: string) => void;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const ticks = useMemo(() => {
    if (items.length <= MAX_TICKS) return items;
    const sampled: ScrollTimelineItem[] = [];
    const step = (items.length - 1) / (MAX_TICKS - 1);
    for (let i = 0; i < MAX_TICKS; i++) {
      const idx = Math.round(i * step);
      sampled.push(items[Math.min(idx, items.length - 1)]);
    }
    return sampled;
  }, [items]);

  const scrollToTick = useCallback(
    (index: number, behavior: ScrollBehavior = "smooth") => {
      const target = ticks[index];
      if (!target) return;
      setActiveIndex(index);
      const el = document.querySelector<HTMLElement>(
        `[data-history-id="${CSS.escape(target.id)}"]`,
      );
      if (el) {
        el.scrollIntoView({ behavior, block: "center" });
      }
      onSelect?.(target.id);
    },
    [ticks, onSelect],
  );

  useEffect(() => {
    if (ticks.length === 0) return;

    let rafId: number | null = null;

    const updateActive = () => {
      rafId = null;
      const anchorY = window.innerHeight * 0.28;
      let closestIdx = 0;
      let closestDist = Number.POSITIVE_INFINITY;

      for (let i = 0; i < ticks.length; i++) {
        const el = document.querySelector<HTMLElement>(
          `[data-history-id="${CSS.escape(ticks[i].id)}"]`,
        );
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const dist = Math.abs(rect.top - anchorY);
        if (dist < closestDist) {
          closestDist = dist;
          closestIdx = i;
        }
      }
      setActiveIndex(closestIdx);
    };

    const onScroll = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(updateActive);
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    updateActive();
    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [ticks]);

  const indexFromClientY = useCallback(
    (clientY: number) => {
      const track = trackRef.current;
      if (!track || ticks.length === 0) return 0;
      const rect = track.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      return Math.round(ratio * (ticks.length - 1));
    },
    [ticks.length],
  );

  useEffect(() => {
    if (!dragging) return;
    const onMove = (event: PointerEvent) => {
      const idx = indexFromClientY(event.clientY);
      setHoveredIndex(idx);
      scrollToTick(idx, "auto");
    };
    const onUp = () => {
      setDragging(false);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [dragging, indexFromClientY, scrollToTick]);

  if (ticks.length < 2) return null;

  const previewIndex = hoveredIndex;
  const previewItem = previewIndex !== null ? ticks[previewIndex] : null;
  const previewPercent =
    previewIndex !== null && ticks.length > 1
      ? (previewIndex / (ticks.length - 1)) * 100
      : 0;

  return (
    <aside
      aria-label="Scroll timeline"
      className="pointer-events-none fixed top-1/2 right-5 z-30 hidden -translate-y-1/2 select-none md:flex"
    >
      <div
        ref={trackRef}
        className="pointer-events-auto relative flex flex-col items-end gap-[5px] py-2 pl-4"
        onMouseLeave={() => {
          if (!dragging) setHoveredIndex(null);
        }}
        onPointerDown={(event) => {
          const idx = indexFromClientY(event.clientY);
          setDragging(true);
          setHoveredIndex(idx);
          scrollToTick(idx, "smooth");
        }}
      >
        {ticks.map((item, idx) => {
          const isActive = idx === activeIndex;
          const dist =
            hoveredIndex !== null ? Math.abs(idx - hoveredIndex) : null;

          let widthPx = 10;
          if (dist === 0) widthPx = 26;
          else if (dist === 1) widthPx = 18;
          else if (dist === 2) widthPx = 13;
          else if (isActive) widthPx = 18;

          return (
            <button
              key={item.id}
              type="button"
              tabIndex={-1}
              aria-label={`${item.dayLabel} · ${item.taskName}`}
              onMouseEnter={() => setHoveredIndex(idx)}
              className="group flex h-2 items-center justify-end py-1 focus:outline-none"
            >
              <span
                className={cn(
                  "block h-[2.5px] rounded-full transition-all duration-150",
                  dist === 0
                    ? "bg-slate-900"
                    : isActive
                      ? "bg-primary"
                      : dist === 1
                        ? "bg-slate-500"
                        : "bg-slate-300/90 group-hover:bg-slate-500",
                )}
                style={{ width: `${widthPx}px` }}
              />
            </button>
          );
        })}

        {previewItem ? (
          <div
            className="pointer-events-none absolute right-10 w-72 -translate-y-1/2 rounded-2xl border border-slate-200/90 bg-white/95 p-3.5 text-left shadow-[0_12px_32px_rgba(15,23,42,0.14)] backdrop-blur-md transition-all duration-100"
            style={{
              top: `${Math.max(12, Math.min(88, previewPercent))}%`,
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-caption font-semibold text-slate-900">
                {previewItem.dayLabel}
              </span>
              <span className="text-caption tabular-nums text-slate-400">
                {formatShortTime(previewItem.changedAt)}
              </span>
            </div>

            <p className="mt-1.5 line-clamp-2 text-xs font-medium leading-snug text-slate-800">
              {previewItem.taskName}
            </p>

            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-caption">
              {previewItem.kind === "postRelease" ? (
                <span className="rounded-md bg-amber-100 px-1.5 py-0.5 font-medium text-amber-800">
                  ปรับ {previewItem.postReleaseLabel}
                </span>
              ) : previewItem.isInitial ? (
                <span className="text-slate-500">
                  เริ่มที่{" "}
                  <span className="font-medium text-slate-800">
                    {previewItem.toStatusName}
                  </span>
                </span>
              ) : (
                <>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                    {previewItem.fromStatusName}
                  </span>
                  <ArrowRight className="h-3 w-3 text-slate-400" />
                  <span
                    className="rounded px-1.5 py-0.5 font-medium text-white"
                    style={{ backgroundColor: previewItem.toStatusColor }}
                  >
                    {previewItem.toStatusName}
                  </span>
                </>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
