import { Suspense } from "react";
import { LoadingContent } from "@/components/ui/loading";
import HistoryPageContent from "./history-content";

export default function HistoryPage() {
  return (
    <Suspense fallback={<LoadingContent />}>
      <HistoryPageContent />
    </Suspense>
  );
}
