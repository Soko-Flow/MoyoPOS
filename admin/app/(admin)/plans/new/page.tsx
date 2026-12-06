import type { Metadata } from "next";
import { PlanNew } from "@/components/pages/plan-editor";

export const metadata: Metadata = { title: "New plan" };

export default function Page() {
  return <PlanNew />;
}
