import { AppShell } from "@/components/app-shell";

/**
 * Shared shell for every signed-in workspace page. Living in a layout keeps
 * the sidebar/header mounted across navigations, so only the content area
 * shows a loading state instead of the whole page flashing.
 */
export default function WorkspaceLayout({ children }: LayoutProps<"/">) {
  return <AppShell>{children}</AppShell>;
}
