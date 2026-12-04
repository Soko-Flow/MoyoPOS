"use client";

import { Suspense } from "react";
import { BusinessView } from "@/components/app/business/business-view";

// The static export has no dynamic routes, so the business id travels in
// the query string: /app/business/view/?id=<id>&tab=<tab>.
export default function BusinessViewPage() {
  return (
    <Suspense fallback={null}>
      <BusinessView />
    </Suspense>
  );
}
