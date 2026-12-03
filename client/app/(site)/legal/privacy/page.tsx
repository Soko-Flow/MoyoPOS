import type { Metadata } from "next";
import { LegalPlaceholder } from "@/components/global/legal-placeholder";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  title: "Privacy Policy",
  description: "How MarketFlow collects, uses and protects your data.",
  path: "/legal/privacy/",
  index: false,
});

export default function PrivacyPage() {
  return <LegalPlaceholder title="Privacy Policy" />;
}
