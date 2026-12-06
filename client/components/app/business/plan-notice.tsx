"use client";

import Link from "next/link";
import { SparklesIcon } from "lucide-react";
import { billingHref, can } from "@/components/app/business/business-parts";
import { messageFor } from "@/components/auth/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { isApiError } from "@/lib/api";
import type { ApiError, Company, PlanCountKey, Subscription } from "@/lib/api";
import { cn } from "@/lib/utils";

const PLAN_CODES = [
  "SUBSCRIPTION_READ_ONLY",
  "SUBSCRIPTION_REQUIRED",
  "PLAN_LIMIT_REACHED",
  "PLAN_FEATURE_UNAVAILABLE",
  "PLAN_TOO_SMALL",
];

export function isPlanError(error: unknown): error is ApiError {
  return PLAN_CODES.some((code) => isApiError(error, code));
}

export function PlanNotice({
  company,
  error,
}: {
  company: Company;
  error: unknown;
}) {
  return (
    <Alert>
      <SparklesIcon />
      <AlertDescription>
        {messageFor(error)}{" "}
        {can(company, "billing.manage") ? (
          <Link
            href={billingHref(company.id)}
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
            See plans
          </Link>
        ) : (
          "Ask an owner to change the plan."
        )}
      </AlertDescription>
    </Alert>
  );
}

/**
 * How much of a plan limit a business uses (counted like the server:
 * active locations; members plus unexpired pending invitations).
 */
export function planUsage(
  subscription: Subscription | null | undefined,
  key: PlanCountKey,
  used: number,
) {
  const plan = subscription?.plan;
  const limit = plan?.limits[key];
  return {
    plan,
    limit,
    used,
    full: typeof limit === "number" && used >= limit,
  };
}

/** Takes the place of an "Add" button when the plan is full. */
export function UpgradeButton({ company }: { company: Company }) {
  return (
    <Link
      href={billingHref(company.id)}
      className={buttonVariants({ size: "sm" })}
    >
      <SparklesIcon />
      Upgrade to add more
    </Link>
  );
}

/** "2 of 3 team members used on the Starter plan." */
export function UsageLine({
  company,
  usage,
  noun,
}: {
  company: Company;
  usage: ReturnType<typeof planUsage>;
  noun: { one: string; many: string };
}) {
  const { plan, limit, used, full } = usage;
  if (!plan) return null;
  return (
    <p
      className={cn(
        "flex flex-wrap items-center gap-x-2 gap-y-1 border bg-muted/40 px-3 py-2 text-xs",
        full && "border-destructive/40",
      )}
    >
      <span>
        {limit === null || limit === undefined
          ? `Unlimited ${noun.many} on the ${plan.name} plan.`
          : `${used} of ${limit} ${limit === 1 ? noun.one : noun.many} used on the ${plan.name} plan.`}
      </span>
      {full && !can(company, "billing.manage") ? (
        <span className="text-muted-foreground">
          Ask an owner to upgrade the plan to add more.
        </span>
      ) : null}
    </p>
  );
}
