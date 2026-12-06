import type { Metadata } from "next";
import { PlanEditor } from "@/components/pages/plan-editor";

export const metadata: Metadata = { title: "Plan" };

export default function Page() {
  return <PlanEditor />;
}
