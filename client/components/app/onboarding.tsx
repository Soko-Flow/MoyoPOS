"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CheckIcon, LogOutIcon } from "lucide-react";
import { useBusinesses } from "@/components/app/businesses";
import { useMe } from "@/components/app/me";
import { AuthSplash } from "@/components/auth/auth-guard";
import { Logo } from "@/components/global/logo";
import { Button } from "@/components/ui/button";
import { authApi } from "@/lib/api";
import type { CompanySummary } from "@/lib/api";
import { cn } from "@/lib/utils";

/**
 * Onboarding for this version (one business per account):
 * sign up → create the business → choose its plan → the dashboard.
 * Both steps are full-screen pages outside the app shell.
 */
export const ONBOARDING = {
  business: "/app/welcome/business/",
  plan: "/app/welcome/plan/",
} as const;

/** Account pages that stay open before onboarding is done (security). */
const ALWAYS_OPEN = ["/app/settings"];

const trim = (path: string) => path.replace(/\/+$/, "") || "/";

/** The businesses this user owns. */
export const ownedBusinesses = (businesses: CompanySummary[] | null) =>
  (businesses ?? []).filter((b) => b.role === "OWNER");

/** The owner's business that still needs its first plan, if any. */
export const businessWithoutPlan = (businesses: CompanySummary[] | null) =>
  ownedBusinesses(businesses).find((b) => b.billing === null);

/** The onboarding page the user must finish first, or null when done. */
export function onboardingStep(businesses: CompanySummary[]): string | null {
  if (businesses.length === 0) return ONBOARDING.business;
  if (businessWithoutPlan(businesses)) return ONBOARDING.plan;
  return null;
}

/**
 * Around the app shell: until onboarding is done, the dashboard (sidebar
 * included) never shows; the user goes to the step they're on. Staff always
 * have a business, so only owners ever see the plan step.
 */
export function OnboardingGate({ children }: { children: React.ReactNode }) {
  const { businesses } = useBusinesses();
  const router = useRouter();
  const pathname = trim(usePathname());

  const open = ALWAYS_OPEN.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
  const step = businesses ? onboardingStep(businesses) : null;
  const redirect = !open && step ? step : null;

  useEffect(() => {
    if (redirect) router.replace(redirect);
  }, [redirect, router]);

  if (open) return children;
  if (businesses === null || redirect) return <AuthSplash />;
  return children;
}

const STEPS = [
  { label: "Account", path: null },
  { label: "Business", path: ONBOARDING.business },
  { label: "Plan", path: ONBOARDING.plan },
] as const;

/**
 * The full-screen frame of the onboarding pages: logo, progress and sign-out,
 * no sidebar. Keeps the user on their current step; once onboarding is done
 * the pages leave on their own (the plan page may go to Billing first).
 */
export function OnboardingShell({ children }: { children: React.ReactNode }) {
  const { businesses } = useBusinesses();
  const me = useMe();
  const router = useRouter();
  const pathname = trim(usePathname());

  const step = businesses ? onboardingStep(businesses) : null;
  const redirect = step && trim(step) !== pathname ? step : null;

  useEffect(() => {
    if (redirect) router.replace(redirect);
  }, [redirect, router]);

  const current = STEPS.findIndex(
    (s) => s.path !== null && trim(s.path) === pathname,
  );

  return (
    <div className="flex min-h-svh flex-1 flex-col bg-muted/30">
      <header className="sticky top-0 z-10 grid h-16 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-4 border-b bg-background/95 px-6 backdrop-blur supports-backdrop-filter:bg-background/80">
        <div className="flex items-center gap-2.5">
          <Logo size={28} />
          <span className="text-sm font-semibold tracking-tight">Moyo</span>
        </div>

        <ol className="hidden items-center gap-3 md:flex" aria-label="Setup">
          {STEPS.map((s, i) => {
            const done = i < current;
            const active = i === current;
            return (
              <li key={s.label} className="flex items-center gap-3">
                {i > 0 ? (
                  <span
                    aria-hidden
                    className={cn(
                      "h-px w-10 bg-border",
                      (done || active) && "bg-foreground/40",
                    )}
                  />
                ) : null}
                <span
                  aria-current={active ? "step" : undefined}
                  className={cn(
                    "flex items-center gap-2 text-xs",
                    active
                      ? "font-medium text-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-6 items-center justify-center rounded-full border text-[11px]",
                      done && "border-foreground bg-foreground text-background",
                      active && "border-foreground text-foreground",
                    )}
                  >
                    {done ? <CheckIcon className="size-3.5" /> : i + 1}
                  </span>
                  {s.label}
                </span>
              </li>
            );
          })}
        </ol>

        <div className="flex items-center justify-end gap-3">
          {me?.email ? (
            <span className="hidden truncate text-xs text-muted-foreground lg:inline">
              {me.email}
            </span>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void authApi.logout().catch(() => undefined)}
          >
            <LogOutIcon />
            Sign out
          </Button>
        </div>
      </header>

      <main className="flex flex-1 flex-col">
        {businesses === null || redirect ? <AuthSplash /> : children}
      </main>
    </div>
  );
}
