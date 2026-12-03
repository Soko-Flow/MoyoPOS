import { Fragment } from "react";
import { absoluteUrl } from "@/lib/site";

const LINKS = [
  { label: "Support", path: "/legal/support/" },
  { label: "Terms of Service", path: "/legal/terms/" },
  { label: "Privacy Policy", path: "/legal/privacy/" },
] as const;

export function AppFooter() {
  return (
    <footer className="flex shrink-0 flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t px-4 py-3 text-xs text-muted-foreground">
      {LINKS.map((link, index) => (
        <Fragment key={link.path}>
          {index > 0 ? (
            <span aria-hidden className="h-3 w-px bg-border" />
          ) : null}
          <a
            href={absoluteUrl(link.path)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-foreground/80 underline-offset-4 hover:text-foreground hover:underline"
          >
            {link.label}
          </a>
        </Fragment>
      ))}
      <span aria-hidden className="h-3 w-px bg-border" />
      <span>© {new Date().getFullYear()} MarketFlow</span>
    </footer>
  );
}
