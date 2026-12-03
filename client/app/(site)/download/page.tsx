import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { JsonLd, softwareApplication } from "@/lib/json-ld";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  title: "Download for Windows",
  description:
    "Download the MarketFlow point of sale app for Windows 10 and Windows 11.",
  path: "/download/",
});

export default function DownloadPage() {
  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-16">
      <JsonLd data={softwareApplication} />
      <h1 className="text-4xl font-semibold tracking-tight">
        Download MarketFlow for Windows
      </h1>
      <p className="mt-4 text-lg text-muted-foreground">
        Install MarketFlow on the computers at your counter, your office or your
        reception.
      </p>
      {/* Replace with a link to the signed installer once a release is published. */}
      <Button size="lg" className="mt-8" disabled>
        Coming soon
      </Button>
      <h2 className="mt-12 text-xl font-semibold">System requirements</h2>
      <ul className="mt-4 list-disc space-y-1 pl-5 text-muted-foreground">
        <li>Windows 10 or Windows 11, 64-bit</li>
        <li>
          An internet connection to sign in and sync; sales keep working offline
        </li>
      </ul>
    </section>
  );
}
