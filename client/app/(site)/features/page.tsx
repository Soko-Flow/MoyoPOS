import type { Metadata } from "next";
import { features } from "@/lib/features";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  title: "Features",
  description:
    "Sales, payments, stock, orders, multiple locations, team roles, reports, hotel reservations and offline mode: everything MarketFlow does.",
  path: "/features/",
});

export default function FeaturesPage() {
  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-16">
      <h1 className="text-4xl font-semibold tracking-tight">
        MarketFlow features
      </h1>
      <p className="mt-4 max-w-2xl text-lg text-muted-foreground">
        One app for selling, managing stock and running your team, from a single
        shop to a business with several locations.
      </p>
      <ul className="mt-10 grid gap-6 sm:grid-cols-2">
        {features.map((feature) => (
          <li key={feature.title} className="border p-5">
            <h2 className="font-medium">{feature.title}</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {feature.description}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
