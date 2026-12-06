"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangleIcon,
  CheckIcon,
  CircleCheckIcon,
  DownloadIcon,
  SmartphoneIcon,
  XIcon,
} from "lucide-react";
import { can, Row, Section } from "@/components/app/business/business-parts";
import {
  ComparePlans,
  PlanCards,
  planColumns,
} from "@/components/app/business/plan-cards";
import type { PlanAction } from "@/components/app/business/plan-cards";
import { CycleToggle, PayDialog } from "@/components/app/business/pay-dialog";
import type { PayRequest } from "@/components/app/business/pay-dialog";
import {
  needsReauth,
  ReauthForm,
  reauthMethodsFrom,
} from "@/components/app/security/reauth-form";
import { messageFor } from "@/components/auth/shared";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { plansApi, subscriptionsApi } from "@/lib/api";
import type {
  BillingCycle,
  Company,
  PageMeta,
  Plan,
  ReauthMethod,
  Subscription,
  SubscriptionInvoice,
  SubscriptionStatus,
} from "@/lib/api";
import {
  COUNT_KEYS,
  COUNTS,
  daysLabel,
  FEATURE_KEYS,
  FEATURES,
  formatDate,
  formatMoney,
  isFreePlan,
  monthlyAmount,
  priceLabel,
} from "@/lib/plans";
import { cn } from "@/lib/utils";

export type SubscriptionState = {
  subscription?: Subscription | null;
  error?: string;
  loading: boolean;
  reload: () => void;
};

export function useSubscription(companyId: string): SubscriptionState {
  const [state, setState] = useState<{
    key: string;
    subscription?: Subscription | null;
    error?: string;
  }>();
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!companyId) return;
    let active = true;
    subscriptionsApi.get(companyId).then(
      (subscription) => {
        if (active) setState({ key: companyId, subscription });
      },
      (err) => {
        if (active) setState({ key: companyId, error: messageFor(err) });
      },
    );
    return () => {
      active = false;
    };
  }, [companyId, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const current = state?.key === companyId ? state : undefined;
  return {
    subscription: current?.subscription,
    error: current?.error,
    loading: !current,
    reload,
  };
}

type BadgeVariant = "secondary" | "outline" | "destructive";

const STATUS: Record<
  SubscriptionStatus,
  { label: string; variant: BadgeVariant }
> = {
  TRIALING: { label: "Free trial", variant: "secondary" },
  ACTIVE: { label: "Active", variant: "secondary" },
  PAST_DUE: { label: "Payment overdue", variant: "destructive" },
  INCOMPLETE: { label: "Not paid yet", variant: "destructive" },
  READ_ONLY: { label: "Read-only", variant: "destructive" },
  CANCELED: { label: "Ended", variant: "outline" },
};

const INVOICE_STATUS: Record<
  SubscriptionInvoice["status"],
  { label: string; variant: BadgeVariant }
> = {
  PENDING: { label: "Waiting", variant: "outline" },
  PAID: { label: "Paid", variant: "secondary" },
  FAILED: { label: "Failed", variant: "destructive" },
};

const KIND: Record<SubscriptionInvoice["kind"], string> = {
  PERIOD: "Plan period",
  UPGRADE: "Upgrade",
};

function periodLabel(sub: Subscription): string {
  switch (sub.status) {
    case "TRIALING":
      return "Trial ends";
    case "ACTIVE":
      return sub.cancelAtPeriodEnd ? "Ends on" : "Paid until";
    case "PAST_DUE":
    case "INCOMPLETE":
      return "Was due on";
    default:
      return "Ended on";
  }
}

function noticeFor(
  sub: Subscription,
): { title: string; text: string; urgent: boolean } | null {
  const left = sub.daysLeft;
  switch (sub.status) {
    case "READ_ONLY":
    case "CANCELED":
      return {
        title: "This business is read-only",
        text: "Sales and changes are paused until the plan is paid. You can still see everything.",
        urgent: true,
      };
    case "PAST_DUE":
      return {
        title: "Payment overdue",
        text: `Pay before ${formatDate(sub.graceEndsAt)} to keep full access.`,
        urgent: true,
      };
    case "INCOMPLETE":
      return {
        title: "Your plan isn't paid yet",
        text: `Pay before ${formatDate(sub.graceEndsAt)} to keep full access.`,
        urgent: true,
      };
    case "TRIALING":
      return left !== null && left <= 7
        ? {
            title: `Trial ends in ${daysLabel(left)}`,
            text: `Pay for ${sub.plan.name} to keep full access after ${formatDate(sub.trialEndsAt ?? sub.currentPeriodEnd)}.`,
            urgent: false,
          }
        : null;
    case "ACTIVE":
      if (left === null || left > 7 || isFreePlan(sub.plan)) return null;
      return {
        title: `Plan ends in ${daysLabel(left)}`,
        text: sub.cancelAtPeriodEnd
          ? "Renewal is off. Turn it back on or pay to keep going."
          : "Pay for the next period to keep full access.",
        urgent: false,
      };
    default:
      return null;
  }
}

export function SubscriptionNotice({
  company,
  subscription,
  onOpenBilling,
}: {
  company: Company;
  subscription?: Subscription | null;
  onOpenBilling?: () => void;
}) {
  if (!subscription) return null;
  const notice = noticeFor(subscription);
  if (!notice) return null;
  const manage = can(company, "billing.manage");
  return (
    <Alert variant={notice.urgent ? "destructive" : "default"}>
      <AlertTriangleIcon />
      <AlertTitle>{notice.title}</AlertTitle>
      <AlertDescription>
        {notice.text}
        {manage ? "" : " Ask an owner to pay for the plan."}
      </AlertDescription>
      {manage && onOpenBilling ? (
        <AlertAction>
          <Button size="sm" variant="outline" onClick={onOpenBilling}>
            Billing
          </Button>
        </AlertAction>
      ) : null}
    </Alert>
  );
}

type ConfirmRequest = {
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  run: () => Promise<unknown>;
  done: string;
};

type Move = "current" | "scheduled" | "checkout" | "upgrade" | "schedule";

function moveTo(sub: Subscription, plan: Plan): Move {
  if (plan.key === sub.plan.key) return "current";
  if (plan.key === sub.scheduledPlan?.key) return "scheduled";
  if (isFreePlan(plan)) return "schedule";
  const paidAndRunning =
    (sub.status === "ACTIVE" || sub.status === "PAST_DUE") &&
    !isFreePlan(sub.plan);
  if (!paidAndRunning) return "checkout";
  return monthlyAmount(plan) > monthlyAmount(sub.plan) ? "upgrade" : "schedule";
}

type Result = {
  ok: boolean;
  text: string;
  /** A paid invoice whose invoice and receipt can be downloaded. */
  invoiceId?: string;
} | null;

export function BillingSection({
  company,
  state,
}: {
  company: Company;
  state: SubscriptionState;
}) {
  const { subscription, error, loading, reload } = state;
  const manage = can(company, "billing.manage");
  const [pay, setPay] = useState<PayRequest | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [result, setResult] = useState<Result>(null);
  const [invoicesVersion, setInvoicesVersion] = useState(0);
  const [resuming, setResuming] = useState(false);

  function refresh(next: Result = null) {
    setResult(next);
    reload();
    setInvoicesVersion((v) => v + 1);
  }

  async function resume() {
    setResuming(true);
    setResult(null);
    try {
      await subscriptionsApi.resume(company.id);
      refresh({ ok: true, text: "Renewal is back on." });
    } catch (err) {
      setResult({ ok: false, text: messageFor(err) });
    } finally {
      setResuming(false);
    }
  }

  if (loading) return <Skeleton className="h-64 w-full" />;

  if (error)
    return (
      <Alert variant="destructive">
        <AlertTriangleIcon />
        <AlertTitle>Billing couldn&apos;t load</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
        <AlertAction>
          <Button size="sm" variant="outline" onClick={reload}>
            Try again
          </Button>
        </AlertAction>
      </Alert>
    );

  if (!subscription)
    return (
      <Alert>
        <AlertTriangleIcon />
        <AlertTitle>No plan yet</AlertTitle>
        <AlertDescription>
          This business has no plan. Contact support to set one up.
        </AlertDescription>
      </Alert>
    );

  const sub = subscription;
  const cycle: BillingCycle = sub.billingCycle ?? "MONTHLY";
  const next = sub.scheduledPlan;
  const paid = !isFreePlan(sub.plan);
  const running =
    sub.status === "ACTIVE" ||
    sub.status === "TRIALING" ||
    sub.status === "PAST_DUE";
  const due =
    sub.status !== "ACTIVE" || (sub.daysLeft !== null && sub.daysLeft <= 30);
  const canPay =
    manage &&
    !sub.pendingInvoice &&
    due &&
    (paid || (next !== null && !isFreePlan(next)));

  function choose(plan: Plan, move: Move, nextCycle: BillingCycle) {
    setChoosing(false);
    setResult(null);
    if (move === "checkout")
      setPay({ kind: "PERIOD", planKey: plan.key, billingCycle: nextCycle });
    else if (move === "upgrade")
      setPay({ kind: "UPGRADE", planKey: plan.key, billingCycle: cycle });
    else if (move === "schedule")
      setConfirm({
        title: `Switch to ${plan.name}?`,
        description: `${company.name} moves to ${plan.name} when the current period ends on ${formatDate(sub.currentPeriodEnd)}. Your locations and team must fit its limits by then.`,
        confirmLabel: "Schedule the change",
        run: () => subscriptionsApi.changePlan(company.id, plan.key),
        done: `${plan.name} starts on ${formatDate(sub.currentPeriodEnd)}.`,
      });
  }

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-3 empty:hidden">
        <SubscriptionNotice company={company} subscription={sub} />
        {manage && sub.pendingInvoice ? (
          <PendingPayment
            key={sub.pendingInvoice.id}
            companyId={company.id}
            invoice={sub.pendingInvoice}
            onSettled={(invoice) =>
              refresh(
                invoice.status === "PAID"
                  ? {
                      ok: true,
                      text: "Payment received. Your plan is up to date. The invoice and receipt were also emailed to the owners.",
                      invoiceId: invoice.id,
                    }
                  : {
                      ok: false,
                      text: "The payment didn't go through. Try again.",
                    },
              )
            }
          />
        ) : null}
        {result ? (
          <Alert variant={result.ok ? "default" : "destructive"}>
            {result.ok ? <CircleCheckIcon /> : <AlertTriangleIcon />}
            <AlertDescription>{result.text}</AlertDescription>
            {result.invoiceId ? (
              <AlertAction>
                <DocumentButtons
                  companyId={company.id}
                  invoiceId={result.invoiceId}
                  variant="outline"
                  onError={(text) => setResult({ ok: false, text })}
                />
              </AlertAction>
            ) : null}
          </Alert>
        ) : null}
      </div>

      <Section
        title="Plan"
        description={
          manage
            ? `You pay in ${company.currency} with mobile money, at Moyo's exchange rate.`
            : "Only owners can change the plan or pay for it."
        }
        action={
          manage ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setChoosing(true)}
            >
              Change plan
            </Button>
          ) : null
        }
      >
        <Row
          label={sub.plan.name}
          description={sub.plan.description ?? undefined}
        >
          <Badge variant={STATUS[sub.status].variant}>
            {STATUS[sub.status].label}
          </Badge>
        </Row>
        <Row label="Price">{priceLabel(sub.plan, cycle)}</Row>
        {sub.currentPeriodEnd || sub.trialEndsAt ? (
          <Row label={periodLabel(sub)}>
            {formatDate(
              sub.status === "TRIALING"
                ? (sub.trialEndsAt ?? sub.currentPeriodEnd)
                : sub.currentPeriodEnd,
            )}
            {sub.daysLeft !== null && sub.daysLeft >= 0 && running
              ? ` (${daysLabel(sub.daysLeft)} left)`
              : ""}
          </Row>
        ) : null}
        {sub.graceEndsAt ? (
          <Row
            label="Full access until"
            description="After this date the business becomes read-only."
          >
            {formatDate(sub.graceEndsAt)}
          </Row>
        ) : null}
        {next ? (
          <Row
            label="Next plan"
            description={`Starts on ${formatDate(sub.currentPeriodEnd)}.`}
          >
            <span className="flex items-center justify-end gap-3">
              {next.name}
              {manage ? (
                <Button
                  size="xs"
                  variant="ghost"
                  onClick={() =>
                    setConfirm({
                      title: `Keep ${sub.plan.name}?`,
                      description: `The switch to ${next.name} is cancelled.`,
                      confirmLabel: "Keep my plan",
                      run: () =>
                        subscriptionsApi.cancelScheduledChange(company.id),
                      done: `You'll stay on ${sub.plan.name}.`,
                    })
                  }
                >
                  Keep {sub.plan.name}
                </Button>
              ) : null}
            </span>
          </Row>
        ) : null}
        {manage && paid && running ? (
          <Row
            label="Keep running after this period"
            description={
              sub.cancelAtPeriodEnd
                ? `Off: the plan ends on ${formatDate(sub.currentPeriodEnd)} and the business becomes read-only.`
                : "On: you get reminders before the end and 7 days of grace if you pay late."
            }
          >
            {sub.cancelAtPeriodEnd ? (
              <Button
                size="sm"
                variant="outline"
                disabled={resuming}
                onClick={() => void resume()}
              >
                {resuming ? <Spinner /> : null}
                Turn on
              </Button>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  setConfirm({
                    title: "Turn off renewal?",
                    description: `${sub.plan.name} ends on ${formatDate(sub.currentPeriodEnd)}. After that, ${company.name} becomes read-only right away, without a grace period. You can turn renewal back on before then.`,
                    confirmLabel: "Turn off",
                    destructive: true,
                    run: () => subscriptionsApi.cancel(company.id),
                    done: "Renewal is off.",
                  })
                }
              >
                Turn off
              </Button>
            )}
          </Row>
        ) : null}
        {canPay ? (
          <Row
            label={
              sub.status === "ACTIVE" ? "Renew early" : "Pay for your plan"
            }
            description="Pay the next period with mobile money."
          >
            <Button
              size="sm"
              onClick={() => {
                setResult(null);
                setPay({ kind: "PERIOD", billingCycle: cycle });
              }}
            >
              <SmartphoneIcon />
              {sub.status === "ACTIVE" ? "Renew now" : "Pay now"}
            </Button>
          </Row>
        ) : null}
      </Section>

      <Section
        title="Usage"
        description="Pending invitations count as team members."
      >
        {COUNT_KEYS.flatMap((key) => {
          const usage = sub.usage[key];
          return usage
            ? [
                <UsageRow
                  key={key}
                  label={COUNTS[key].label}
                  used={usage.used}
                  limit={usage.limit}
                />,
              ]
            : [];
        })}
      </Section>

      <Section title="Included in your plan">
        <ul className="grid gap-x-6 gap-y-2 px-4 py-3.5 text-xs sm:grid-cols-2">
          {FEATURE_KEYS.map((key) => {
            const on = sub.plan.limits[key];
            return (
              <li
                key={key}
                className={cn(
                  "flex items-center gap-2",
                  !on && "text-muted-foreground",
                )}
              >
                {on ? (
                  <CheckIcon className="size-3.5" />
                ) : (
                  <XIcon className="size-3.5" />
                )}
                {FEATURES[key]}
              </li>
            );
          })}
        </ul>
      </Section>

      {manage ? (
        <InvoiceList companyId={company.id} version={invoicesVersion} />
      ) : null}

      {choosing ? (
        <ChangePlanDialog
          subscription={sub}
          onClose={() => setChoosing(false)}
          onChoose={choose}
        />
      ) : null}
      {pay ? (
        <PayDialog
          company={company}
          request={pay}
          onClose={() => setPay(null)}
          onStarted={() => refresh()}
        />
      ) : null}
      {confirm ? (
        <ConfirmDialog
          request={confirm}
          onClose={() => setConfirm(null)}
          onDone={(text) => {
            setConfirm(null);
            refresh({ ok: true, text });
          }}
        />
      ) : null}
    </div>
  );
}

function UsageRow({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit: number | null;
}) {
  const percent = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const full = limit !== null && used >= limit;
  return (
    <Row
      label={label}
      description={limit === null ? "Unlimited" : `${used} of ${limit} used`}
    >
      {limit === null ? (
        <span className="text-muted-foreground">{used} used</span>
      ) : (
        <div
          className="h-1.5 w-32 bg-muted"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={limit}
          aria-valuenow={used}
          aria-label={label}
        >
          <div
            className={cn("h-full bg-primary", full && "bg-destructive")}
            style={{ width: `${percent}%` }}
          />
        </div>
      )}
    </Row>
  );
}

const POLL_MS = 5_000;
const POLL_TICKS = 36;

function PendingPayment({
  companyId,
  invoice,
  onSettled,
}: {
  companyId: string;
  invoice: SubscriptionInvoice;
  onSettled: (invoice: SubscriptionInvoice) => void;
}) {
  const [checking, setChecking] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = useRef(false);
  const settle = useRef(onSettled);

  useEffect(() => {
    settle.current = onSettled;
  });

  const finish = useCallback((next: SubscriptionInvoice) => {
    if (next.status === "PENDING" || done.current) return;
    done.current = true;
    settle.current(next);
  }, []);

  useEffect(() => {
    let ticks = 0;
    const timer = setInterval(() => {
      ticks += 1;
      if (done.current) {
        clearInterval(timer);
        return;
      }
      if (ticks > POLL_TICKS) {
        clearInterval(timer);
        setSlow(true);
        return;
      }
      const call =
        ticks % 4 === 0
          ? subscriptionsApi.checkInvoice
          : subscriptionsApi.invoice;
      call(companyId, invoice.id).then(finish, () => undefined);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [companyId, invoice.id, finish]);

  async function checkNow() {
    setChecking(true);
    setError(null);
    try {
      const next = await subscriptionsApi.checkInvoice(companyId, invoice.id);
      if (next.status === "PENDING")
        setError(
          "Not approved yet. Approve it on your phone, then check again.",
        );
      finish(next);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setChecking(false);
    }
  }

  return (
    <Alert>
      <SmartphoneIcon />
      <AlertTitle>Waiting for the payment</AlertTitle>
      <AlertDescription>
        Approve the {formatMoney(invoice.amount.value, invoice.amount.currency)}{" "}
        payment for {invoice.plan?.name ?? "your plan"} on your phone. This page
        updates by itself.
        {slow
          ? " It's taking longer than usual. If you approved it, check again."
          : ""}
        {error ? (
          <span className="mt-1 block text-destructive">{error}</span>
        ) : null}
      </AlertDescription>
      <AlertAction>
        <Button
          size="sm"
          variant="outline"
          disabled={checking}
          onClick={() => void checkNow()}
        >
          {checking ? <Spinner /> : null}
          Check now
        </Button>
      </AlertAction>
    </Alert>
  );
}

function ChangePlanDialog({
  subscription,
  onClose,
  onChoose,
}: {
  subscription: Subscription;
  onClose: () => void;
  onChoose: (plan: Plan, move: Move, cycle: BillingCycle) => void;
}) {
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cycle, setCycle] = useState<BillingCycle>(
    subscription.billingCycle ?? "MONTHLY",
  );

  useEffect(() => {
    let active = true;
    plansApi.list().then(
      (list) => {
        if (active) setPlans(list);
      },
      (err) => {
        if (active) setError(messageFor(err));
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const hasYearly = plans?.some((p) => p.yearlyPrice) ?? false;

  const actionFor = (plan: Plan): PlanAction => {
    const move = moveTo(subscription, plan);
    // Checkout pays a period in the chosen cycle; an upgrade is monthly.
    const noCycle =
      move === "checkout" &&
      cycle === "YEARLY" &&
      !plan.yearlyPrice &&
      !isFreePlan(plan);
    return {
      label: noCycle ? "Monthly only" : MOVE_LABELS[move],
      onClick: () => onChoose(plan, move, cycle),
      disabled: move === "current" || move === "scheduled" || noCycle,
      primary: move === "upgrade" || move === "checkout",
    };
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="top-[4vh] max-h-[92vh] sm:max-w-7xl">
        <DialogHeader>
          <DialogTitle>Change plan</DialogTitle>
          <DialogDescription>
            An upgrade starts as soon as it&apos;s paid, prorated for the rest
            of your period. A smaller plan starts at your next renewal.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="items-center gap-8 bg-muted/30 px-6 py-8">
          {hasYearly ? <CycleToggle value={cycle} onChange={setCycle} /> : null}
          {error ? (
            <FieldError>{error}</FieldError>
          ) : !plans ? (
            <div className={cn("grid w-full gap-6", planColumns(3))}>
              <Skeleton className="h-112" />
              <Skeleton className="h-112" />
              <Skeleton className="h-112" />
            </div>
          ) : (
            <>
              <PlanCards
                plans={plans}
                cycle={cycle}
                currentKey={subscription.plan.key}
                actionFor={actionFor}
              />
              <ComparePlans
                plans={plans}
                cycle={cycle}
                currentKey={subscription.plan.key}
                actionFor={actionFor}
                className="max-w-6xl pt-4"
              />
            </>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

const MOVE_LABELS: Record<Move, string> = {
  current: "Current plan",
  scheduled: "Starts at renewal",
  checkout: "Choose",
  upgrade: "Upgrade now",
  schedule: "Switch at renewal",
};

function ConfirmDialog({
  request,
  onClose,
  onDone,
}: {
  request: ConfirmRequest;
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reauth, setReauth] = useState<ReauthMethod[] | null>(null);

  async function run() {
    setPending(true);
    setError(null);
    try {
      await request.run();
      onDone(request.done);
    } catch (err) {
      if (needsReauth(err)) setReauth(reauthMethodsFrom(err));
      else setError(messageFor(err));
      setPending(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent showCloseButton={!pending}>
        {reauth ? (
          <ReauthForm
            methods={reauth}
            onCancel={onClose}
            onDone={() => {
              setReauth(null);
              void run();
            }}
          />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{request.title}</DialogTitle>
              <DialogDescription>{request.description}</DialogDescription>
            </DialogHeader>
            {error ? (
              <DialogBody>
                <FieldError>{error}</FieldError>
              </DialogBody>
            ) : null}
            <DialogFooter>
              <Button variant="outline" disabled={pending} onClick={onClose}>
                Cancel
              </Button>
              <Button
                variant={request.destructive ? "destructive" : "default"}
                disabled={pending}
                onClick={() => void run()}
              >
                {pending ? <Spinner /> : null}
                {request.confirmLabel}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Downloads the invoice and the receipt of a paid subscription invoice. */
function DocumentButtons({
  companyId,
  invoiceId,
  size = "sm",
  variant = "ghost",
  onError,
}: {
  companyId: string;
  invoiceId: string;
  size?: "xs" | "sm";
  variant?: "ghost" | "outline";
  onError: (text: string) => void;
}) {
  const [downloading, setDownloading] = useState<"invoice" | "receipt" | null>(
    null,
  );

  async function download(which: "invoice" | "receipt") {
    setDownloading(which);
    try {
      await subscriptionsApi.downloadDocument(companyId, invoiceId, which);
    } catch (err) {
      onError(messageFor(err));
    } finally {
      setDownloading(null);
    }
  }

  return (
    <div className="flex items-center gap-1">
      {(["invoice", "receipt"] as const).map((which) => (
        <Button
          key={which}
          size={size}
          variant={variant}
          disabled={downloading !== null}
          aria-label={`Download the ${which} (PDF)`}
          onClick={() => void download(which)}
        >
          {downloading === which ? <Spinner /> : <DownloadIcon />}
          {which === "invoice" ? "Invoice" : "Receipt"}
        </Button>
      ))}
    </div>
  );
}

function InvoiceList({
  companyId,
  version,
}: {
  companyId: string;
  version: number;
}) {
  const key = `${companyId}:${version}`;
  const [list, setList] = useState<{
    key: string;
    items: SubscriptionInvoice[];
    meta?: PageMeta;
  }>();
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let active = true;
    subscriptionsApi.invoices(companyId, 1).then(
      (page) => {
        if (!active) return;
        setList({ key, ...page });
        setError(null);
      },
      (err) => {
        if (active) setError(messageFor(err));
      },
    );
    return () => {
      active = false;
    };
  }, [companyId, key]);

  async function loadMore() {
    const meta = list?.meta;
    if (!meta?.hasNext) return;
    setLoadingMore(true);
    try {
      const page = await subscriptionsApi.invoices(companyId, meta.page + 1);
      setList((l) =>
        l ? { ...l, items: [...l.items, ...page.items], meta: page.meta } : l,
      );
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <Section
      title="Invoices"
      description="The invoice and receipt are also emailed to the owners when a payment goes through."
    >
      {!list ? (
        error ? (
          <p className="px-4 py-3.5 text-xs text-destructive">{error}</p>
        ) : (
          <div className="px-4 py-3.5">
            <Skeleton className="h-10 w-full" />
          </div>
        )
      ) : list.items.length === 0 ? (
        <p className="px-4 py-3.5 text-xs text-muted-foreground">
          No invoices yet.
        </p>
      ) : (
        list.items.map((invoice) => (
          <Row
            key={invoice.id}
            label={`${invoice.plan?.name ?? "Plan"} · ${KIND[invoice.kind]}`}
            description={`${formatDate(invoice.paidAt ?? invoice.createdAt)} · ${formatDate(invoice.periodStart)} – ${formatDate(invoice.periodEnd)}`}
          >
            <div className="flex items-center justify-end gap-3">
              <span className="font-medium">
                {formatMoney(invoice.amount.value, invoice.amount.currency)}
              </span>
              <Badge variant={INVOICE_STATUS[invoice.status].variant}>
                {INVOICE_STATUS[invoice.status].label}
              </Badge>
              {invoice.status === "PAID" ? (
                <DocumentButtons
                  companyId={companyId}
                  invoiceId={invoice.id}
                  size="xs"
                  onError={setError}
                />
              ) : null}
            </div>
          </Row>
        ))
      )}
      {list && error ? (
        <p className="px-4 py-3 text-xs text-destructive">{error}</p>
      ) : null}
      {list?.meta?.hasNext ? (
        <div className="px-4 py-3">
          <Button
            size="sm"
            variant="ghost"
            disabled={loadingMore}
            onClick={() => void loadMore()}
          >
            {loadingMore ? <Spinner /> : null}
            Show more
          </Button>
        </div>
      ) : null}
    </Section>
  );
}
