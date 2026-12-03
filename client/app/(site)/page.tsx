import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { features, sectors } from "@/lib/features";
import { JsonLd, softwareApplication } from "@/lib/json-ld";
import { pageMetadata } from "@/lib/metadata";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  ...pageMetadata({
    title: site.title,
    description: site.description,
    path: "/",
  }),
  title: { absolute: site.title },
};

export default function HomePage() {
  return (
    <>
      <JsonLd data={softwareApplication} />

      <section className="mx-auto flex w-full max-w-6xl flex-col items-start gap-6 px-4 py-20">
        <p className="text-sm font-medium text-muted-foreground">
          {site.tagline}
        </p>
        <h1 className="max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">
          The point of sale that keeps your business flowing
        </h1>
        <p className="max-w-2xl text-lg text-muted-foreground">
          MarketFlow helps restaurants, shops, hotels, bars, pharmacies and salons
          sell, track stock and manage their team from one app, with cash,
          mobile money and bank payments, even when the internet is down.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/download/" className={buttonVariants({ size: "lg" })}>
            Download for Windows
          </Link>
          <Link
            href="/features/"
            className={buttonVariants({ variant: "outline", size: "lg" })}
          >
            See all features
          </Link>
        </div>
      </section>

      <section aria-labelledby="sectors" className="border-y bg-muted/40">
        <div className="mx-auto w-full max-w-6xl px-4 py-12">
          <h2 id="sectors" className="text-2xl font-semibold">
            Built for businesses that serve customers every day
          </h2>
          <ul className="mt-6 flex flex-wrap gap-2">
            {sectors.map((sector) => (
              <li
                key={sector}
                className="border bg-background px-3 py-1.5 text-sm"
              >
                {sector}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section
        aria-labelledby="highlights"
        className="mx-auto w-full max-w-6xl px-4 py-16"
      >
        <h2 id="highlights" className="text-2xl font-semibold">
          Everything you need at the counter and behind it
        </h2>
        <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {features.slice(0, 6).map((feature) => (
            <li key={feature.title} className="border p-5">
              <h3 className="font-medium">{feature.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                {feature.description}
              </p>
            </li>
          ))}
        </ul>
        <Link
          href="/features/"
          className={`${buttonVariants({ variant: "link" })} mt-6 px-0`}
        >
          Explore every feature
        </Link>
      </section>
    </>
  );
}
