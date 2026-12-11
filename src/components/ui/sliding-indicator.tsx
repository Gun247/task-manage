"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * A single highlight that glides to the active item of a segmented control.
 * It reads the active element from the DOM (by `activeSelector`), so it works
 * for Radix tabs (`[data-state=active]`) and plain buttons alike. Position and
 * width are moved with CSS transitions, so a quick second click retargets from
 * where the highlight is on screen instead of jumping.
 *
 * The parent must be `position: relative`; items should sit above it (z-[1]).
 */
export function SlidingIndicator({
  activeSelector,
  className,
}: {
  activeSelector: string;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const indicator = ref.current;
    const container = indicator?.parentElement;
    if (!indicator || !container) return;

    let placed = false;
    let frame = 0;

    const place = () => {
      const active = container.querySelector<HTMLElement>(activeSelector);
      if (!active) {
        indicator.style.opacity = "0";
        return;
      }
      if (!placed) {
        // First placement: appear in place, no slide in from the edge.
        indicator.style.transition = "none";
      }
      indicator.style.opacity = "1";
      indicator.style.width = `${active.offsetWidth}px`;
      indicator.style.height = `${active.offsetHeight}px`;
      indicator.style.transform = `translate(${active.offsetLeft}px, ${active.offsetTop}px)`;
      if (!placed) {
        placed = true;
        // Force the start position, then turn transitions back on.
        void indicator.offsetWidth;
        indicator.style.transition = "";
      }
    };

    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };

    place();
    const mutations = new MutationObserver(schedule);
    mutations.observe(container, {
      subtree: true,
      attributes: true,
      attributeFilter: ["data-state", "data-active", "aria-pressed", "aria-selected"],
    });
    const resize = new ResizeObserver(schedule);
    resize.observe(container);
    for (const child of Array.from(container.children)) {
      if (child !== indicator) resize.observe(child);
    }

    return () => {
      cancelAnimationFrame(frame);
      mutations.disconnect();
      resize.disconnect();
    };
  }, [activeSelector]);

  return (
    <span
      ref={ref}
      aria-hidden
      className={cn(
        "pointer-events-none absolute top-0 left-0 z-0 opacity-0 transition-[transform,width,height] duration-[250ms] ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none",
        className,
      )}
    />
  );
}
