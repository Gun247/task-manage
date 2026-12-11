"use client";

import { useEffect, useState } from "react";

/** Wait until after the browser paints so route navigation feels instant. */
export function useAfterPaint() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let inner = 0;
    const done = () => {
      if (!cancelled) setReady(true);
    };
    const frame = window.requestAnimationFrame(() => {
      inner = window.requestAnimationFrame(done);
    });
    // Browsers pause animation frames in background tabs, so a page opened
    // with Ctrl/Cmd+click would never start loading. Fall back to a timer.
    const timer = window.setTimeout(done, 150);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      window.cancelAnimationFrame(inner);
      window.clearTimeout(timer);
    };
  }, []);

  return ready;
}
