"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const formatter = new Intl.NumberFormat("en-US");
const DURATION_MS = 450;

function easeOutCubic(t: number) {
  return 1 - (1 - t) ** 3;
}

/**
 * Counts from the number on screen to `value` instead of jumping. If `value`
 * changes mid-count, it continues from whatever is showing at that moment.
 * Screen readers get only the final value; the moving digits are hidden from them.
 */
export function AnimatedNumber({
  value,
  className,
}: {
  value: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  // React renders the first value only; after that the effect owns the text,
  // so a re-render never snaps a running count to its end.
  const [initial] = useState(value);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const from = shown.current;
    const to = value;
    if (from === to) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      shown.current = to;
      el.textContent = formatter.format(to);
      return;
    }

    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION_MS);
      const current = Math.round(from + (to - from) * easeOutCubic(t));
      shown.current = current;
      el.textContent = formatter.format(current);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return (
    <span className={cn("tabular-nums", className)}>
      <span ref={ref} aria-hidden>
        {formatter.format(initial)}
      </span>
      <span className="sr-only">{formatter.format(value)}</span>
    </span>
  );
}
