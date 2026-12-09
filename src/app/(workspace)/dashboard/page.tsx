import { Suspense } from "react";
import { LoadingContent } from "@/components/ui/loading";
import DashboardPageContent from "./dashboard-content";

export default function DashboardPage() {
  return (
    <Suspense fallback={<LoadingContent />}>
      <DashboardPageContent />
    </Suspense>
  );
}
