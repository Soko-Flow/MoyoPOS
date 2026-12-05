import { JsonLd, siteGraph } from "@/lib/json-ld";

export default function SiteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <JsonLd data={siteGraph} />
      <main className="flex flex-1 flex-col">{children}</main>
    </>
  );
}
