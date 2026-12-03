"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS: Record<string, { text: string; label: string; href: string }> = {
  "/app/login": {
    text: "No account yet?",
    label: "Create one",
    href: "/app/register/",
  },
  "/app/register": {
    text: "Already have an account?",
    label: "Sign in",
    href: "/app/login/",
  },
  "/app/forgot-password": {
    text: "Remembered it?",
    label: "Sign in",
    href: "/app/login/",
  },
};

export function AuthSwitchLink({ className }: { className?: string }) {
  const pathname = usePathname().replace(/\/$/, "");
  const link = LINKS[pathname];
  if (!link) return null;

  return (
    <p className={className}>
      {link.text}{" "}
      <Link
        href={link.href}
        className="text-foreground underline-offset-4 hover:underline"
      >
        {link.label}
      </Link>
    </p>
  );
}
