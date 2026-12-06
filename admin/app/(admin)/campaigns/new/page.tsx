import type { Metadata } from "next";
import { CampaignNew } from "@/components/pages/campaign-new";

export const metadata: Metadata = { title: "New campaign" };

export default function Page() {
  return <CampaignNew />;
}
