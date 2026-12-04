import type { Metadata } from "next";
import { InviteView } from "@/components/site/staff/invite-view";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = {
  ...pageMetadata({
    title: "Your invitation",
    description: "Accept an invitation to join a business on Moyo.",
    path: "/invite/",
    index: false,
  }),
  referrer: "no-referrer",
};

export default function InvitePage() {
  return <InviteView />;
}
