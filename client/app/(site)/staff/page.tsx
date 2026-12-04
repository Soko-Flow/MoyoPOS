import { Suspense } from "react";
import type { Metadata } from "next";
import { StaffPortal } from "@/components/site/staff/staff-portal";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  title: "My work",
  description: "Your role, PIN and activity in the businesses you work for.",
  path: "/staff/",
  index: false,
});

export default function StaffPage() {
  return (
    <Suspense>
      <StaffPortal />
    </Suspense>
  );
}
