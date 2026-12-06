import type { Metadata } from "next";
import { SecurityLog } from "@/components/pages/security-log";

export const metadata: Metadata = { title: "Security log" };

export default function Page() {
  return <SecurityLog />;
}
