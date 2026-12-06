import type { Metadata } from "next";
import { UserDetail } from "@/components/pages/user-detail";

export const metadata: Metadata = { title: "User" };

export default function Page() {
  return <UserDetail />;
}
