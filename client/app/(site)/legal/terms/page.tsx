import type { Metadata } from "next";
import { LegalPlaceholder } from "@/components/global/legal-placeholder";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  title: "Terms of Service",
  description: "The terms that apply when you use SokoFlow.",
  path: "/legal/terms/",
  index: false,
});

export default function TermsPage() {
  return <LegalPlaceholder title="Terms of Service" />;
}
