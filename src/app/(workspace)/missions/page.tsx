import { Suspense } from "react";
import { LoadingContent } from "@/components/ui/loading";
import { MissionsPageContent } from "./missions-content";

export default function MissionsPage() {
  return (
    <Suspense fallback={<LoadingContent />}>
      <MissionsPageContent />
    </Suspense>
  );
}
