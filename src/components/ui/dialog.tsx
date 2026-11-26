"use client";

import { useCallback, useRef } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

function assignRef<T>(ref: React.Ref<T> | undefined, value: T | null) {
  if (typeof ref === "function") ref(value);
  else if (ref) ref.current = value;
}

/** Radix unmounts only after animationend. This releases the layer if that event never arrives. */
function useExitFallback(animationName: string, fallbackMs: number) {
  const timerRef = useRef<number | null>(null);
  const observerRef = useRef<MutationObserver | null>(null);

  return useCallback(
    (node: HTMLElement | null) => {
      observerRef.current?.disconnect();
      observerRef.current = null;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (!node) return;

      const schedule = () => {
        if (node.getAttribute("data-state") !== "closed") return;
        if (timerRef.current !== null) window.clearTimeout(timerRef.current);
        const delay = window.matchMedia("(prefers-reduced-motion: reduce)")
          .matches
          ? 40
          : fallbackMs;
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          if (!node.isConnected || node.getAttribute("data-state") !== "closed") {
            return;
          }
          node.dispatchEvent(
            new AnimationEvent("animationend", { animationName }),
          );
        }, delay);
      };

      const observer = new MutationObserver(schedule);
      observer.observe(node, {
        attributes: true,
        attributeFilter: ["data-state"],
      });
      observerRef.current = observer;
    },
    [animationName, fallbackMs],
  );
}

function SheetOverlay({
  ref,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  const exitRef = useExitFallback("overlay-out", 320);
  return (
    <DialogPrimitive.Overlay
      {...props}
      ref={(node) => {
        exitRef(node);
        assignRef(ref, node);
      }}
    />
  );
}

function SheetFrame({
  ref,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content>) {
  const exitRef = useExitFallback("sheet-out", 480);
  return (
    <DialogPrimitive.Content
      {...props}
      ref={(node) => {
        exitRef(node);
        assignRef(ref, node);
      }}
    />
  );
}

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;
export const DialogPortal = DialogPrimitive.Portal;

export function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      className={cn(
        "fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] transition-opacity data-[state=open]:animate-[overlay-in_200ms_ease-out_both] data-[state=closed]:animate-[overlay-out_160ms_ease-in_both]",
        className,
      )}
      {...props}
    />
  );
}

export function DialogContent({
  className,
  children,
  variant = "center",
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  variant?: "center" | "sheet";
}) {
  if (variant === "sheet") {
    return (
      <DialogPortal>
        <SheetOverlay
          className={cn(
            "sheet-overlay bg-slate-900/25 backdrop-blur-[2px]",
            "data-[state=open]:animate-[overlay-in_280ms_ease-out_both]",
            "data-[state=closed]:animate-[overlay-out_240ms_ease-in_both]",
          )}
        />
        <SheetFrame
          className={cn(
            "sheet-panel fixed z-50 flex flex-col overflow-hidden border border-slate-200/90 bg-white will-change-transform",
            "inset-x-0 bottom-0 top-auto max-h-[min(92dvh,100%)] w-full rounded-t-2xl pb-[env(safe-area-inset-bottom)] shadow-[0_-16px_48px_-24px_rgba(15,23,42,0.35)]",
            "sm:inset-y-3 sm:right-3 sm:left-auto sm:bottom-3 sm:max-h-none sm:w-[min(32rem,calc(100vw-1.5rem))] sm:rounded-2xl sm:pb-0 sm:shadow-[0_24px_60px_-24px_rgba(15,23,42,0.45)]",
            "data-[state=open]:animate-[sheet-in_520ms_cubic-bezier(0.22,1,0.36,1)_both]",
            "data-[state=closed]:animate-[sheet-out_420ms_cubic-bezier(0.4,0,1,1)_both]",
            className,
          )}
          {...props}
        >
          {children}
          <DialogPrimitive.Close
            aria-label="ปิด"
            className="absolute top-3.5 right-3.5 z-10 flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <X className="h-4 w-4" />
          </DialogPrimitive.Close>
        </SheetFrame>
      </DialogPortal>
    );
  }

  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Content
        className={cn(
          "fixed left-1/2 top-1/2 z-50 max-h-[min(92dvh,100%)] w-[calc(100%-1.5rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-slate-200/85 bg-white p-5 shadow-[0_24px_64px_-20px_rgba(15,23,42,0.28)] focus:outline-none sm:p-6",
          className,
        )}
        {...props}
      >
        {children}
        <DialogPrimitive.Close
          aria-label="ปิด"
          className="absolute top-3.5 right-3.5 z-10 flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          <X className="h-4 w-4" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPortal>
  );
}

export function DialogHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("mb-4 flex flex-col gap-1 pr-8", className)}
      {...props}
    />
  );
}

export function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      className={cn(
        "text-base font-semibold tracking-tight text-slate-900 sm:text-lg",
        className,
      )}
      {...props}
    />
  );
}

export function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      className={cn("text-sm leading-snug text-slate-500", className)}
      {...props}
    />
  );
}

export function DialogFooter({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "mt-5 flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end",
        className,
      )}
      {...props}
    />
  );
}
