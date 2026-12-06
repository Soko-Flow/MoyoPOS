import type { Metadata } from "next";
import { CampaignDetail } from "@/components/pages/campaign-detail";

export const metadata: Metadata = { title: "Campaign" };

export default function Page() {
  return <CampaignDetail />;
}
