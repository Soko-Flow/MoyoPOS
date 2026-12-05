import type { Metadata } from "next";
import { pageMetadata } from "@/lib/metadata";
import { site } from "@/lib/site";
import { ModeToggle } from "@/components/ui/theme-button";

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
    <section className="flex flex-1 items-center justify-center px-4">
      <p>Hello MoyoPOS App</p>
      <ModeToggle />
    </section>
  );
}
