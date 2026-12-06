import type { Metadata } from "next";
import { PlatformAccount } from "@/components/pages/platform-account";

export const metadata: Metadata = { title: "Platform account" };

export default function Page() {
  return <PlatformAccount />;
}
