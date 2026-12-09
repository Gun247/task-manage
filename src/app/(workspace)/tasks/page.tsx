import { Suspense } from "react";
import { LoadingContent } from "@/components/ui/loading";
import { TasksPageContent } from "./tasks-content";

export default function TasksPage() {
  return (
    <Suspense fallback={<LoadingContent />}>
      <TasksPageContent />
    </Suspense>
  );
}
