"use client";

import { Suspense } from "react";
import { BillingView } from "@/components/app/business/billing-view";

// The static export has no dynamic routes, so the business id travels in
// the query string: /app/billing/?id=<id>.
export default function BillingPage() {
  return (
    <Suspense fallback={null}>
      <BillingView />
    </Suspense>
  );
}
