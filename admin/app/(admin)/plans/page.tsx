import type { Metadata } from "next";
import { PlansList } from "@/components/pages/plans-list";

export const metadata: Metadata = { title: "Plans" };

export default function Page() {
  return <PlansList />;
}
