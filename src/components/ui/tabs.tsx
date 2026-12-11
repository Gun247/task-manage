"use client";

import * as TabsPrimitive from "@radix-ui/react-tabs";
import { cn } from "@/lib/utils";
import { SlidingIndicator } from "@/components/ui/sliding-indicator";

export const Tabs = TabsPrimitive.Root;

export function TabsList({
  className,
  children,
  indicator = true,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> & {
  /** Glide a white highlight to the active tab. Off for lists that style the active tab themselves. */
  indicator?: boolean;
}) {
  return (
    <TabsPrimitive.List
      className={cn(
        "relative inline-flex h-10 items-stretch gap-1 rounded-lg bg-slate-100 p-1",
        className,
      )}
      {...props}
    >
      {indicator ? (
        <SlidingIndicator
          activeSelector=":scope > [data-state=active]"
          className="rounded-md bg-white shadow-sm"
        />
      ) : null}
      {children}
    </TabsPrimitive.List>
  );
}

export function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        "relative z-[1] inline-flex h-full items-center justify-center rounded-md px-3 text-sm font-medium text-slate-500 transition-colors hover:text-slate-700 data-[state=active]:text-primary",
        className,
      )}
      {...props}
    />
  );
}

export function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content className={cn("mt-4", className)} {...props} />
  );
}
