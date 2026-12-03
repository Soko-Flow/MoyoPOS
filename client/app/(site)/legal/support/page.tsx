import type { Metadata } from "next";
import { LegalPlaceholder } from "@/components/global/legal-placeholder";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  title: "Contact support",
  description: "Get help with MarketFlow.",
  path: "/legal/support/",
  index: false,
});

export default function SupportPage() {
  return <LegalPlaceholder title="Contact support" />;
}
