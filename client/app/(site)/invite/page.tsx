import type { Metadata } from "next";
import { InviteView } from "@/components/site/staff/invite-view";

export const metadata: Metadata = {
  title: "Your invitation",
  robots: { index: false, follow: false },
};

export default function InvitePage() {
  return <InviteView />;
}
