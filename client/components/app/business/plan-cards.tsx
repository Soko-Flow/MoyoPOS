"use client";

import { CheckIcon, MinusIcon, SparklesIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { BillingCycle, Plan } from "@/lib/api";
import {
  COUNT_KEYS,
  COUNTS,
  FEATURE_KEYS,
  FEATURES,
  isFreePlan,
  limitLabel,
} from "@/lib/plans";
import { cn } from "@/lib/utils";

/**
 * The plan cards and the comparison table, shared by onboarding (choose the
 * first plan) and Billing (change plan). The caller decides what each plan's
 * button does through `actionFor`.
 */

export type PlanAction = {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  /** The filled button style (the default for the highlighted plan). */
  primary?: boolean;
  pending?: boolean;
};

type Shared = {
  plans: Plan[];
  /** Which price to show first. */
  cycle?: BillingCycle;
  /** The key of the business's current plan, marked on its card and column. */
  currentKey?: string;
  actionFor: (plan: Plan) => PlanAction;
};

export const COMPARE_ID = "compare-plans";

export const wholeMoney = (amount: number, currency: string) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);

/** What a yearly price saves against twelve months, in whole percent. */
export function yearlySaving(plan: Plan) {
  const month = plan.monthlyPrice?.amount;
  const year = plan.yearlyPrice?.amount;
  if (!month || !year) return 0;
  return Math.round((1 - year / (month * 12)) * 100);
}

/** The price in the chosen cycle, or the other one when that's missing. */
function mainPrice(plan: Plan, cycle: BillingCycle) {
  const yearly = cycle === "YEARLY" && plan.yearlyPrice;
  const price = yearly
    ? plan.yearlyPrice
    : (plan.monthlyPrice ?? plan.yearlyPrice);
  const per = yearly || !plan.monthlyPrice ? "year" : "month";
  return price ? { ...price, per } : null;
}

function priceText(plan: Plan, cycle: BillingCycle) {
  if (isFreePlan(plan)) return "Free";
  const price = mainPrice(plan, cycle);
  return price
    ? `${wholeMoney(price.amount, price.currency)} / ${price.per}`
    : "—";
}

/** True when `plan` has every limit and feature of `other`, or more. */
function coversPlan(plan: Plan, other: Plan) {
  const counts = COUNT_KEYS.every((key) => {
    const mine = plan.limits[key];
    const theirs = other.limits[key];
    return mine === null || (theirs !== null && mine >= theirs);
  });
  return (
    counts && FEATURE_KEYS.every((k) => plan.limits[k] || !other.limits[k])
  );
}

const scrollToCompare = () =>
  document
    .getElementById(COMPARE_ID)
    ?.scrollIntoView({ behavior: "smooth", block: "start" });

/** The grid width that suits the number of plans. */
export function planColumns(count: number) {
  if (count <= 1) return "max-w-sm";
  if (count === 2) return "max-w-3xl md:grid-cols-2";
  return "max-w-6xl md:grid-cols-2 xl:grid-cols-3";
}

export function PlanCards({
  plans,
  cycle = "MONTHLY",
  currentKey,
  actionFor,
  trialAvailable,
  noteFor,
  className,
}: Shared & {
  /** Show each plan's free trial line (onboarding). */
  trialAvailable?: boolean;
  /** An extra line at the bottom of a card. */
  noteFor?: (plan: Plan) => string | null;
  className?: string;
}) {
  return (
    <div
      className={cn("grid w-full gap-6", planColumns(plans.length), className)}
    >
      {plans.map((plan, i) => (
        <PlanCard
          key={plan.key}
          plan={plan}
          previous={
            i > 0 && coversPlan(plan, plans[i - 1]) ? plans[i - 1] : undefined
          }
          cycle={cycle}
          current={plan.key === currentKey}
          action={actionFor(plan)}
          trialAvailable={trialAvailable}
          note={noteFor?.(plan) ?? null}
        />
      ))}
    </div>
  );
}

/** The limits every card shows; the rest are in the comparison. */
const CARD_COUNTS = ["establishments", "members", "products"] as const;
/** At most this many features on a card. */
const CARD_FEATURES = 4;

function PlanCard({
  plan,
  previous,
  cycle,
  current,
  action,
  trialAvailable,
  note,
}: {
  plan: Plan;
  /** The plan before this one: the card lists what this one adds. */
  previous?: Plan;
  cycle: BillingCycle;
  current: boolean;
  action: PlanAction;
  trialAvailable?: boolean;
  note: string | null;
}) {
  const added = FEATURE_KEYS.filter(
    (key) => plan.limits[key] && !previous?.limits[key],
  );
  const shown = added.slice(0, CARD_FEATURES);
  const free = isFreePlan(plan);
  const trial = trialAvailable !== undefined && !free && plan.trialDays > 0;
  const price = mainPrice(plan, cycle);
  const saving = yearlySaving(plan);
  const other = price?.per === "year" ? plan.monthlyPrice : plan.yearlyPrice;

  return (
    <div
      className={cn(
        "relative flex flex-col border bg-background p-6 transition-shadow hover:shadow-md",
        plan.highlighted &&
          "border-foreground/60 shadow-md ring-1 ring-foreground/60",
      )}
    >
      {current || plan.highlighted ? (
        <div className="absolute -top-2.5 left-6 flex gap-1.5">
          {current ? <Badge variant="secondary">Current plan</Badge> : null}
          {plan.highlighted ? <Badge>Most popular</Badge> : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-1">
        <h3 className="text-lg font-semibold">{plan.name}</h3>
        {plan.description ? (
          <p className="text-sm text-muted-foreground">{plan.description}</p>
        ) : null}
      </div>

      <div className="mt-5 flex items-baseline gap-1.5">
        <span className="text-4xl font-semibold tracking-tight">
          {free || !price ? "Free" : wholeMoney(price.amount, price.currency)}
        </span>
        {!free && price ? (
          <span className="text-sm text-muted-foreground">/ {price.per}</span>
        ) : null}
      </div>
      <p className="mt-1 min-h-4 text-xs text-muted-foreground">
        {free
          ? "No card, no payment."
          : other
            ? `or ${wholeMoney(other.amount, other.currency)} / ${price?.per === "year" ? "month" : "year"}${saving > 0 && price?.per === "month" ? ` (save ${saving}%)` : ""}`
            : price?.per === "year" && saving > 0
              ? `Save ${saving}% against monthly`
              : ""}
      </p>

      {trialAvailable !== undefined ? (
        <p
          className={cn(
            "mt-4 flex min-h-5 items-center gap-1.5 text-xs",
            trial && trialAvailable ? "font-medium" : "text-muted-foreground",
          )}
        >
          {trial ? (
            trialAvailable ? (
              <>
                <SparklesIcon className="size-3.5" />
                {plan.trialDays} days free, then{" "}
                {price ? wholeMoney(price.amount, price.currency) : "paid"}
              </>
            ) : (
              "Free trial already used: pay within 7 days"
            )
          ) : null}
        </p>
      ) : null}

      <ActionButton
        action={action}
        highlighted={plan.highlighted}
        className="mt-5 w-full"
      />

      <div className="mt-6 flex flex-1 flex-col border-t pt-6">
        <ul className="flex flex-col gap-2.5 text-sm">
          {CARD_COUNTS.map((key) => (
            <li key={key} className="flex items-start gap-2">
              <CheckIcon className="mt-0.5 size-4 shrink-0" />
              {limitLabel(key, plan.limits[key])}
            </li>
          ))}
        </ul>

        {previous ? (
          <p className="mt-5 text-xs font-medium">
            {added.length
              ? `Everything in ${previous.name}, plus:`
              : `Everything in ${previous.name}`}
          </p>
        ) : added.length ? (
          <p className="mt-5 text-xs font-medium">Includes:</p>
        ) : null}
        {shown.length ? (
          <ul className="mt-2.5 flex flex-col gap-2.5 text-sm">
            {shown.map((key) => (
              <li key={key} className="flex items-start gap-2">
                <CheckIcon className="mt-0.5 size-4 shrink-0" />
                {FEATURES[key]}
              </li>
            ))}
          </ul>
        ) : null}

        <button
          type="button"
          onClick={scrollToCompare}
          className="mt-auto self-start pt-5 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          {added.length > shown.length
            ? `+ ${added.length - shown.length} more · compare plans`
            : "Compare plans"}
        </button>
        {note ? (
          <p className="mt-4 text-xs text-muted-foreground">{note}</p>
        ) : null}
      </div>
    </div>
  );
}

function ActionButton({
  action,
  highlighted,
  size,
  className,
}: {
  action: PlanAction;
  highlighted: boolean;
  size?: "sm";
  className?: string;
}) {
  return (
    <Button
      size={size}
      className={className}
      variant={(action.primary ?? highlighted) ? "default" : "outline"}
      disabled={action.disabled}
      onClick={action.onClick}
    >
      {action.pending ? <Spinner /> : null}
      {action.label}
    </Button>
  );
}

const countValue = (limit: number | null) =>
  limit === null ? "Unlimited" : new Intl.NumberFormat("en-US").format(limit);

function Dash() {
  return (
    <MinusIcon
      className="mx-auto size-4 text-muted-foreground/60"
      aria-label="Not included"
    />
  );
}

/** Every limit and feature side by side, below the cards. */
export function ComparePlans({
  plans,
  cycle = "MONTHLY",
  currentKey,
  actionFor,
  className,
}: Shared & { className?: string }) {
  const column = (plan: Plan) => cn(plan.highlighted && "bg-muted/50");
  const groups: {
    title: string;
    rows: { label: string; cell: (plan: Plan) => React.ReactNode }[];
  }[] = [
    {
      title: "Pricing",
      rows: [
        {
          label: "Monthly price",
          cell: (plan) =>
            isFreePlan(plan) ? (
              "Free"
            ) : plan.monthlyPrice ? (
              wholeMoney(plan.monthlyPrice.amount, plan.monthlyPrice.currency)
            ) : (
              <Dash />
            ),
        },
        {
          label: "Yearly price",
          cell: (plan) =>
            isFreePlan(plan) ? (
              "Free"
            ) : plan.yearlyPrice ? (
              `${wholeMoney(plan.yearlyPrice.amount, plan.yearlyPrice.currency)}${yearlySaving(plan) > 0 ? ` (save ${yearlySaving(plan)}%)` : ""}`
            ) : (
              <Dash />
            ),
        },
        {
          label: "Free trial",
          cell: (plan) =>
            !isFreePlan(plan) && plan.trialDays > 0 ? (
              `${plan.trialDays} days`
            ) : (
              <Dash />
            ),
        },
      ],
    },
    {
      title: "Limits",
      rows: COUNT_KEYS.map((key) => ({
        label: COUNTS[key].label,
        cell: (plan: Plan) => countValue(plan.limits[key]),
      })),
    },
    {
      title: "Features",
      rows: FEATURE_KEYS.map((key) => ({
        label: FEATURES[key],
        cell: (plan: Plan) =>
          plan.limits[key] ? (
            <CheckIcon className="mx-auto size-4" aria-label="Included" />
          ) : (
            <Dash />
          ),
      })),
    },
  ];

  return (
    <section
      id={COMPARE_ID}
      className={cn("flex w-full scroll-mt-6 flex-col gap-6", className)}
    >
      <div className="flex flex-col gap-1.5 text-center">
        <h2 className="text-2xl font-semibold tracking-tight">Compare plans</h2>
        <p className="text-sm text-muted-foreground">
          Everything each plan includes, side by side.
        </p>
      </div>

      <div className="overflow-x-auto border bg-background">
        <table className="w-full min-w-160 border-collapse text-sm">
          <thead>
            <tr className="border-b">
              <th className="w-1/3 p-4 text-left align-bottom font-normal text-muted-foreground">
                <span className="sr-only">Feature</span>
              </th>
              {plans.map((plan) => (
                <th
                  key={plan.key}
                  scope="col"
                  className={cn("p-4 text-center align-top", column(plan))}
                >
                  <div className="flex flex-col items-center gap-1">
                    <span className="flex flex-wrap items-center justify-center gap-1.5 font-semibold">
                      {plan.name}
                      {plan.key === currentKey ? (
                        <Badge variant="secondary">Current</Badge>
                      ) : plan.highlighted ? (
                        <Badge variant="secondary">Popular</Badge>
                      ) : null}
                    </span>
                    <span className="text-xs font-normal text-muted-foreground">
                      {priceText(plan, cycle)}
                    </span>
                    <ActionButton
                      action={actionFor(plan)}
                      highlighted={plan.highlighted}
                      size="sm"
                      className="mt-2"
                    />
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          {groups.map((group) => (
            <tbody key={group.title}>
              <tr className="border-b bg-muted/30">
                <th
                  scope="colgroup"
                  colSpan={plans.length + 1}
                  className="px-4 py-2 text-left text-xs font-medium tracking-wide text-muted-foreground uppercase"
                >
                  {group.title}
                </th>
              </tr>
              {group.rows.map((row) => (
                <tr key={row.label} className="border-b last:border-b-0">
                  <th scope="row" className="px-4 py-3 text-left font-normal">
                    {row.label}
                  </th>
                  {plans.map((plan) => (
                    <td
                      key={plan.key}
                      className={cn("px-4 py-3 text-center", column(plan))}
                    >
                      {row.cell(plan)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </section>
  );
}
