"use client";

import { useRouter } from "next/navigation";
import { CampaignForm } from "@/components/admin/campaign-form";
import { useGuard } from "@/components/admin/guard";
import { Page } from "@/components/admin/parts";
import { campaignsApi } from "@/lib/api";
import { campaignHref } from "./campaigns-list";

export function CampaignNew() {
  const guard = useGuard();
  const router = useRouter();

  return (
    <Page
      title="New campaign"
      description="Saved as a draft. Preview it and send yourself a test before sending."
      back={{ href: "/campaigns/", label: "Campaigns" }}
    >
      <CampaignForm
        submitLabel="Save draft"
        onSubmit={async (values) => {
          const campaign = await guard(() =>
            campaignsApi.create({
              ...values,
              preheader: values.preheader ?? undefined,
            }),
          );
          router.replace(campaignHref(campaign.id));
        }}
      />
    </Page>
  );
}
