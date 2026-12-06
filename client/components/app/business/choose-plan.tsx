"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { SparklesIcon } from "lucide-react";
import { billingHref } from "@/components/app/business/business-parts";
import {
  ComparePlans,
  PlanCards,
  planColumns,
} from "@/components/app/business/plan-cards";
import type { PlanAction } from "@/components/app/business/plan-cards";
import { useBusinesses } from "@/components/app/businesses";
import {
  businessWithoutPlan,
  onboardingStep,
} from "@/components/app/onboarding";
import { ENTER, messageFor } from "@/components/auth/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { companiesApi, plansApi, subscriptionsApi } from "@/lib/api";
import type { Plan } from "@/lib/api";
import { isFreePlan } from "@/lib/plans";
import { cn } from "@/lib/utils";

/**
 * Onboarding step 3, full screen: the owner picks the plan of the business
 * they just created. A plan with a free trial starts right away; a paid plan
 * without one starts unpaid, with 7 days to pay from Billing.
 */
export function ChoosePlanView() {
  const router = useRouter();
  const { businesses, reload } = useBusinesses();
  const business = businessWithoutPlan(businesses);

  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [plansError, setPlansError] = useState<string | null>(null);
  const [plansVersion, setPlansVersion] = useState(0);
  // One free trial per owner. Assume it's available until the server says
  // otherwise; the server decides either way.
  const [trialAvailable, setTrialAvailable] = useState(true);
  const [extraCurrencies, setExtraCurrencies] = useState<string[]>([]);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    plansApi.list().then(
      (list) => {
        if (!active) return;
        setPlans(list);
        setPlansError(null);
      },
      (err) => {
        if (active) setPlansError(messageFor(err));
      },
    );
    return () => {
      active = false;
    };
  }, [plansVersion]);

  useEffect(() => {
    let active = true;
    companiesApi.options().then(
      (options) => {
        if (active) setTrialAvailable(options.trialAvailable);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, []);

  // A plan with one currency removes the others: say so on its card.
  const businessId = business?.id;
  useEffect(() => {
    if (!businessId) return;
    let active = true;
    companiesApi.get(businessId).then(
      (company) => {
        if (active) setExtraCurrencies(company.secondaryCurrencies);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [businessId]);

  // Onboarding already finished elsewhere: go to the dashboard. (The shell
  // handles "create the business first".)
  const finished =
    businesses !== null && onboardingStep(businesses) === null && !done;
  useEffect(() => {
    if (finished) router.replace("/app/");
  }, [finished, router]);

  async function choose(plan: Plan) {
    if (!business || pendingKey) return;
    setPendingKey(plan.key);
    setError(null);
    try {
      const subscription = await subscriptionsApi.start(business.id, plan.key);
      setDone(true);
      // The plan is set now; a failed refresh shouldn't show an error.
      await reload().catch(() => undefined);
      router.replace(
        subscription.status === "INCOMPLETE"
          ? billingHref(business.id)
          : "/app/",
      );
    } catch (err) {
      setError(messageFor(err));
      setPendingKey(null);
    }
  }

  const actionFor = (plan: Plan): PlanAction => ({
    label: isFreePlan(plan)
      ? "Start for free"
      : plan.trialDays > 0 && trialAvailable
        ? `Start ${plan.trialDays}-day free trial`
        : `Choose ${plan.name}`,
    onClick: () => void choose(plan),
    disabled: pendingKey !== null,
    pending: pendingKey === plan.key,
  });

  const noteFor = (plan: Plan) =>
    extraCurrencies.length && !plan.limits.secondaryCurrencies
      ? `One currency only: ${extraCurrencies.join(", ")} will be removed from your business.`
      : null;

  const anyTrial = plans?.some((p) => p.trialDays > 0 && !isFreePlan(p));

  return (
    <div className="flex w-full flex-1 flex-col items-center gap-10 px-6 py-10 lg:py-16">
      <div
        className={cn(
          "flex max-w-2xl flex-col items-center gap-3 text-center",
          ENTER,
        )}
      >
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          Step 3 of 3
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-balance">
          Choose a plan{business ? ` for ${business.name}` : ""}
        </h1>
        <p className="text-sm text-muted-foreground">
          Your plan sets how many locations, team members and products your
          business can have. You can upgrade any time from Billing.
        </p>
        {anyTrial ? (
          <span className="mt-1 inline-flex items-center gap-2 border bg-background px-3 py-1 text-xs">
            <SparklesIcon className="size-3.5" />
            {trialAvailable
              ? "Free trial included: no payment today"
              : "You've used your free trial: paid plans start with 7 days to pay"}
          </span>
        ) : null}
      </div>

      {error ? (
        <Alert variant="destructive" className="w-full max-w-3xl">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {plansError ? (
        <div className="flex w-full max-w-md flex-col items-center gap-3 border bg-background p-6 text-center text-sm">
          <span className="text-destructive">{plansError}</span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setPlansError(null);
              setPlansVersion((n) => n + 1);
            }}
          >
            Try again
          </Button>
        </div>
      ) : !plans || !business ? (
        <div className={cn("grid w-full gap-6", planColumns(3))}>
          <Skeleton className="h-112" />
          <Skeleton className="h-112" />
          <Skeleton className="h-112" />
        </div>
      ) : plans.length === 0 ? (
        <div className="w-full max-w-md border bg-background p-6 text-center text-sm text-muted-foreground">
          No plans are available right now. Please try again later or contact
          support.
        </div>
      ) : (
        <>
          <PlanCards
            plans={plans}
            actionFor={actionFor}
            trialAvailable={trialAvailable}
            noteFor={noteFor}
            className={ENTER}
          />
          <ComparePlans
            plans={plans}
            actionFor={actionFor}
            className="max-w-6xl pt-6"
          />
        </>
      )}

      <p className="max-w-2xl text-center text-xs text-muted-foreground">
        Prices are in US dollars. You pay in your business&apos;s currency at
        Moyo&apos;s exchange rate, by mobile money.
      </p>
    </div>
  );
}
