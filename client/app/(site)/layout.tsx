import Image from "next/image";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { JsonLd, siteGraph } from "@/lib/json-ld";
import { site } from "@/lib/site";

const nav = [
  { href: "/features/", label: "Features" },
  { href: "/download/", label: "Download" },
  { href: "/legal/support/", label: "Support" },
];

const legal = [
  { href: "/legal/terms/", label: "Terms of Service" },
  { href: "/legal/privacy/", label: "Privacy Policy" },
  { href: "/legal/support/", label: "Contact support" },
];

export default function SiteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <JsonLd data={siteGraph} />
      <header className="border-b">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2 font-semibold">
            <Image
              src="/icons/icon-192.png"
              alt=""
              width={28}
              height={28}
              priority
            />
            {site.name}
          </Link>
          <nav aria-label="Main" className="flex items-center gap-1">
            {nav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>

      <main className="flex flex-1 flex-col">{children}</main>

      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {site.name}. {site.tagline}
          </p>
          <nav aria-label="Legal" className="flex flex-wrap gap-4">
            {legal.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="hover:text-foreground"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </footer>
    </>
  );
}
