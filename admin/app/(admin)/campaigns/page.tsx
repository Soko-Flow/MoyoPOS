import type { Metadata } from "next";
import { CampaignsList } from "@/components/pages/campaigns-list";

export const metadata: Metadata = { title: "Campaigns" };

export default function Page() {
  return <CampaignsList />;
}
