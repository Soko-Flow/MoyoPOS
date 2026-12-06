"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import Image from "next/image";
import {
  AlertTriangleIcon,
  CheckIcon,
  ClockIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  SmartphoneIcon,
} from "lucide-react";
import { errorsFor, isCancelled, messageFor } from "@/components/auth/shared";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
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
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { isApiError, subscriptionsApi } from "@/lib/api";
import type {
  BillingCycle,
  Company,
  PaymentOptions,
  PaymentProvider,
  SubscriptionQuote,
} from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/plans";
import { cn } from "@/lib/utils";

export type PayRequest = {
  kind: "PERIOD" | "UPGRADE";
  planKey?: string;
  billingCycle: BillingCycle;
};

export function CycleToggle({
  value,
  onChange,
  disabled,
}: {
  value: BillingCycle;
  onChange: (cycle: BillingCycle) => void;
  disabled?: boolean;
}) {
  return (
    <div className="inline-flex self-start border bg-background">
      {(["MONTHLY", "YEARLY"] as const).map((cycle) => (
        <Button
          key={cycle}
          type="button"
          size="sm"
          variant={value === cycle ? "default" : "ghost"}
          disabled={disabled}
          aria-pressed={value === cycle}
          onClick={() => onChange(cycle)}
        >
          {cycle === "MONTHLY" ? "Monthly" : "Yearly"}
        </Button>
      ))}
    </div>
  );
}

type Load<T> = { value?: T; error?: string };

/** Why a provider can't take this amount, or null when it can. */
function amountProblem(
  provider: PaymentProvider,
  amount: number,
  currency: string,
): string | null {
  const min = provider.minAmount === null ? null : Number(provider.minAmount);
  const max = provider.maxAmount === null ? null : Number(provider.maxAmount);
  if (min !== null && amount < min)
    return `Minimum ${formatMoney(min, currency)}`;
  if (max !== null && amount > max)
    return `Maximum ${formatMoney(max, currency)}`;
  if (provider.wholeAmounts && !Number.isInteger(amount))
    return "Whole amounts only";
  return null;
}

const digitsOnly = (value: string) => value.replace(/\D/g, "");

/** The local part of a stored number, when it has this country's prefix. */
function localPart(phone: string | null, prefix: string | null): string {
  const digits = digitsOnly(phone ?? "");
  if (!prefix) return phone ?? "";
  return digits.startsWith(prefix) ? digits.slice(prefix.length) : "";
}

function fullNumber(input: string, prefix: string | null): string {
  if (!prefix) return `+${digitsOnly(input)}`;
  return `+${prefix}${digitsOnly(input).replace(/^0+/, "")}`;
}

function ProviderLogo({ provider }: { provider: PaymentProvider }) {
  if (provider.logo)
    return (
      <Image
        src={provider.logo}
        alt=""
        width={40}
        height={40}
        unoptimized
        className="size-10 shrink-0 object-contain"
      />
    );
  const initials = provider.name
    .split(/\s+/)
    .map((word) => word[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <span
      aria-hidden
      className="flex size-10 shrink-0 items-center justify-center bg-muted text-xs font-semibold text-muted-foreground"
    >
      {initials}
    </span>
  );
}

function ProviderPicker({
  providers,
  selected,
  amount,
  currency,
  disabled,
  onSelect,
}: {
  providers: PaymentProvider[];
  selected: string | null;
  amount: number | null;
  currency: string;
  disabled: boolean;
  onSelect: (provider: string) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Mobile money provider"
      className="grid gap-2 sm:grid-cols-2"
    >
      {providers.map((provider) => {
        const closed = provider.status === "CLOSED";
        const problem =
          amount === null ? null : amountProblem(provider, amount, currency);
        const unavailable = closed || problem !== null;
        const active = selected === provider.provider;
        return (
          <button
            key={provider.provider}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled || unavailable}
            onClick={() => onSelect(provider.provider)}
            className={cn(
              "relative flex items-center gap-3 border bg-background p-3 text-left transition-colors outline-none",
              "hover:border-foreground/30 focus-visible:ring-2 focus-visible:ring-ring/50",
              "disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-border",
              active &&
                "border-primary ring-1 ring-primary hover:border-primary",
            )}
          >
            <ProviderLogo provider={provider} />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-sm font-medium">
                {provider.name}
              </span>
              <span className="text-xs text-muted-foreground">
                {closed
                  ? "Unavailable right now"
                  : (problem ??
                    (provider.status === "DELAYED"
                      ? "Slower than usual"
                      : "Mobile money"))}
              </span>
            </span>
            {active ? (
              <span className="absolute top-2 right-2 flex size-4 items-center justify-center bg-primary text-primary-foreground">
                <CheckIcon className="size-3" />
              </span>
            ) : provider.status === "DELAYED" && !unavailable ? (
              <ClockIcon className="absolute top-2 right-2 size-3.5 text-amber-600" />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function ApprovalSteps({ provider }: { provider: PaymentProvider }) {
  const manual = provider.pinPrompt === "MANUAL";
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="text-muted-foreground">
        {manual
          ? `${provider.name} doesn't send a prompt by itself. Start the approval on your phone:`
          : `You'll get a ${provider.name} prompt on your phone. Enter your PIN to approve.`}
      </p>
      {provider.help ? (
        <div className="border bg-muted/40 px-3 py-2">
          {!manual ? (
            <p className="mb-1 text-xs font-medium">
              {provider.help.title ?? "Not getting the prompt?"}
            </p>
          ) : null}
          <ol className="list-decimal space-y-0.5 pl-4 text-xs text-muted-foreground">
            {provider.help.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}

type Sent = { provider: PaymentProvider; phoneNumber: string; amount: string };

export function PayDialog({
  company,
  request,
  onClose,
  onStarted,
}: {
  company: Company;
  request: PayRequest;
  onClose: () => void;
  /** The payment was sent (or one is already waiting): refresh the page. */
  onStarted: () => void;
}) {
  const { kind, planKey } = request;
  const [cycle, setCycle] = useState<BillingCycle>(request.billingCycle);
  const [quote, setQuote] = useState<
    Load<SubscriptionQuote> & { cycle?: BillingCycle }
  >();
  const [options, setOptions] = useState<Load<PaymentOptions>>();
  const [optionsVersion, setOptionsVersion] = useState(0);
  const [provider, setProvider] = useState<string | null>(null);
  const [pickedByHand, setPickedByHand] = useState(false);
  const [suggested, setSuggested] = useState<string | null>(null);
  const [phone, setPhone] = useState<string | null>(null);
  const [errors, setErrors] = useState<
    Partial<Record<"phoneNumber" | "provider" | "form", string>>
  >({});
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);

  useEffect(() => {
    let active = true;
    subscriptionsApi
      .quote(company.id, {
        kind,
        planKey,
        billingCycle: kind === "PERIOD" ? cycle : undefined,
      })
      .then(
        (value) => {
          if (active) setQuote({ cycle, value });
        },
        (err) => {
          if (active) setQuote({ cycle, error: messageFor(err) });
        },
      );
    return () => {
      active = false;
    };
  }, [company.id, kind, planKey, cycle]);

  useEffect(() => {
    let active = true;
    subscriptionsApi.paymentOptions(company.id).then(
      (value) => {
        if (active) setOptions({ value });
      },
      (err) => {
        if (active) setOptions({ error: messageFor(err) });
      },
    );
    return () => {
      active = false;
    };
  }, [company.id, optionsVersion]);

  const current = quote?.cycle === cycle ? quote : undefined;
  const q = current?.value;
  const plan = quote?.value?.plan;
  const opts = options?.value;
  const prefix = opts?.prefix ?? null;
  // The stored contact number fills the field until the user types.
  const phoneInput = phone ?? localPart(company.contactPhone, prefix);
  const providers = opts?.providers ?? [];
  const amount = q ? formatMoney(q.amount.value, q.amount.currency) : null;

  // A provider that is closed or can't take this amount isn't a choice (the
  // amount changes with the billing cycle).
  const usable = (p: PaymentProvider) =>
    p.status !== "CLOSED" &&
    (!q || amountProblem(p, q.amount.value, q.amount.currency) === null);
  const picked = providers.find((p) => p.provider === provider);
  const chosen = picked && usable(picked) ? picked : null;

  async function predict() {
    const phoneNumber = fullNumber(phoneInput, prefix);
    if (!/^\+[1-9]\d{7,14}$/.test(phoneNumber)) return;
    try {
      const result = await subscriptionsApi.predictProvider(
        company.id,
        phoneNumber,
      );
      const match = providers.find((p) => p.provider === result.provider);
      if (!match || !usable(match)) return;
      if (!pickedByHand || !chosen) {
        setProvider(match.provider);
        setSuggested(null);
      } else if (match.provider !== chosen.provider)
        setSuggested(match.provider);
    } catch {
      // Only a hint: the user picks the provider either way.
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!q || !chosen) {
      if (!chosen)
        setErrors({ provider: "Choose your mobile money provider." });
      return;
    }
    const phoneNumber = fullNumber(phoneInput, prefix);
    if (!/^\+[1-9]\d{7,14}$/.test(phoneNumber)) {
      setErrors({
        phoneNumber: prefix
          ? "Enter your mobile money number."
          : "Enter the number with its country code, like +243 970 000 000.",
      });
      return;
    }
    setPending(true);
    setErrors({});
    const key = crypto.randomUUID();
    try {
      const { invoice, payment } =
        kind === "UPGRADE"
          ? await subscriptionsApi.upgrade(
              company.id,
              {
                planKey: planKey ?? "",
                phoneNumber,
                provider: chosen.provider,
              },
              key,
            )
          : await subscriptionsApi.checkout(
              company.id,
              {
                billingCycle: cycle,
                phoneNumber,
                provider: chosen.provider,
                ...(planKey ? { planKey } : {}),
              },
              key,
            );
      if (invoice.status === "FAILED") {
        setErrors({
          form:
            payment.failure?.message ??
            "The payment didn't go through. Check the number and the provider, then try again.",
        });
        setPending(false);
        return;
      }
      setSent({ provider: chosen, phoneNumber, amount: amount ?? "" });
      setPending(false);
      onStarted();
    } catch (err) {
      setPending(false);
      if (isCancelled(err)) return;
      if (isApiError(err, "SUBSCRIPTION_PAYMENT_PENDING")) {
        onStarted();
        onClose();
        return;
      }
      if (
        isApiError(err, "PAYMENT_PROVIDER_CLOSED") ||
        isApiError(err, "PAYMENT_PROVIDER_UNAVAILABLE")
      )
        setOptionsVersion((v) => v + 1);
      setErrors(errorsFor(err, ["phoneNumber", "provider"] as const));
    }
  }

  if (sent)
    return (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Check your phone</DialogTitle>
            <DialogDescription>
              Approve the {sent.amount} payment on {sent.phoneNumber}. Billing
              updates by itself once it&apos;s approved.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            <div className="flex items-center gap-3 border bg-muted/40 p-3">
              <ProviderLogo provider={sent.provider} />
              <div className="flex flex-col">
                <span className="text-sm font-medium">
                  {sent.provider.name}
                </span>
                <span className="text-xs text-muted-foreground">
                  Waiting for your approval
                </span>
              </div>
              <Spinner className="ml-auto" />
            </div>
            <ApprovalSteps provider={sent.provider} />
          </DialogBody>
          <DialogFooter>
            <Button onClick={onClose}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );

  const noProviders = opts && providers.length === 0;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent showCloseButton={!pending} className="sm:max-w-3xl">
        <form onSubmit={(event) => void submit(event)}>
          <DialogHeader>
            <DialogTitle>
              {kind === "UPGRADE"
                ? `Upgrade to ${plan?.name ?? "…"}`
                : `Pay for ${plan?.name ?? "your plan"}`}
            </DialogTitle>
            <DialogDescription>
              Pay with mobile money. You approve the payment on your phone.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="grid gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            {/* Order summary */}
            <aside className="flex flex-col gap-4 border bg-muted/40 p-4">
              <div className="flex flex-col gap-1">
                <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {kind === "UPGRADE" ? "Upgrade" : "Plan"}
                </span>
                <span className="text-base font-semibold">
                  {plan?.name ?? <Skeleton className="h-5 w-24" />}
                </span>
              </div>
              {kind === "PERIOD" && plan?.monthlyPrice && plan.yearlyPrice ? (
                <CycleToggle
                  value={cycle}
                  onChange={setCycle}
                  disabled={pending}
                />
              ) : null}
              {current?.error ? (
                <span className="text-xs text-destructive">
                  {current.error}
                </span>
              ) : !q ? (
                <Skeleton className="h-16 w-full" />
              ) : (
                <div className="flex flex-col gap-1">
                  <span className="text-3xl font-semibold tracking-tight">
                    {amount}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {kind === "UPGRADE"
                      ? `Prorated until ${formatDate(q.periodEnd)}`
                      : `${formatDate(q.periodStart)} – ${formatDate(q.periodEnd)}`}
                  </span>
                  {q.amount.currency !== "USD" ? (
                    <span className="text-xs text-muted-foreground">
                      {formatMoney(q.amountUsd, "USD")} at 1 USD ={" "}
                      {Number(q.exchangeRate).toLocaleString("en-US")}{" "}
                      {q.amount.currency}
                    </span>
                  ) : null}
                </div>
              )}
              <div className="mt-auto flex items-start gap-2 border-t pt-3 text-xs text-muted-foreground">
                <ShieldCheckIcon className="mt-px size-3.5 shrink-0" />
                <span>
                  Payments go through pawaPay. Moyo never sees your PIN. A quick
                  check confirms you&apos;re human before paying.
                </span>
              </div>
            </aside>

            {/* Payment */}
            <div className="flex flex-col gap-5">
              <Field data-invalid={!!errors.provider}>
                <FieldLabel>Mobile money provider</FieldLabel>
                {options?.error ? (
                  <Alert variant="destructive">
                    <AlertTriangleIcon />
                    <AlertTitle>Providers couldn&apos;t load</AlertTitle>
                    <AlertDescription>{options.error}</AlertDescription>
                    <AlertAction>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setOptions(undefined);
                          setOptionsVersion((v) => v + 1);
                        }}
                      >
                        <RefreshCwIcon />
                        Retry
                      </Button>
                    </AlertAction>
                  </Alert>
                ) : !opts ? (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Skeleton className="h-16" />
                    <Skeleton className="h-16" />
                    <Skeleton className="h-16" />
                    <Skeleton className="h-16" />
                  </div>
                ) : noProviders ? (
                  <Alert>
                    <AlertTriangleIcon />
                    <AlertTitle>
                      Mobile money isn&apos;t available yet
                    </AlertTitle>
                    <AlertDescription>
                      Paying in {opts.currency} isn&apos;t available for your
                      country yet. Contact support.
                    </AlertDescription>
                  </Alert>
                ) : (
                  <ProviderPicker
                    providers={providers}
                    selected={chosen?.provider ?? null}
                    amount={q?.amount.value ?? null}
                    currency={q?.amount.currency ?? opts.currency}
                    disabled={pending}
                    onSelect={(next) => {
                      setProvider(next);
                      setPickedByHand(true);
                      setSuggested(null);
                      setErrors({});
                    }}
                  />
                )}
                <FieldError>{errors.provider}</FieldError>
              </Field>

              <Field data-invalid={!!errors.phoneNumber}>
                <FieldLabel htmlFor="billing-phone">
                  Mobile money number
                </FieldLabel>
                <InputGroup>
                  {prefix ? (
                    <InputGroupAddon>
                      <InputGroupText>+{prefix}</InputGroupText>
                    </InputGroupAddon>
                  ) : null}
                  <InputGroupInput
                    id="billing-phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel-national"
                    placeholder={prefix ? "970 000 000" : "+243 970 000 000"}
                    value={phoneInput}
                    disabled={pending}
                    aria-invalid={!!errors.phoneNumber}
                    onChange={(event) => {
                      setPhone(event.target.value);
                      setSuggested(null);
                      setErrors({});
                    }}
                    onBlur={() => void predict()}
                  />
                </InputGroup>
                {suggested ? (
                  <FieldDescription>
                    This number looks like{" "}
                    {providers.find((p) => p.provider === suggested)?.name}.{" "}
                    <button
                      type="button"
                      className="text-foreground underline underline-offset-4"
                      onClick={() => {
                        setProvider(suggested);
                        setSuggested(null);
                      }}
                    >
                      Use it
                    </button>
                  </FieldDescription>
                ) : (
                  <FieldDescription>
                    The number registered with {chosen?.name ?? "your provider"}
                    .
                  </FieldDescription>
                )}
                <FieldError>{errors.phoneNumber}</FieldError>
              </Field>

              {chosen ? <ApprovalSteps provider={chosen} /> : null}

              {errors.form ? (
                <Alert variant="destructive">
                  <AlertTriangleIcon />
                  <AlertDescription>{errors.form}</AlertDescription>
                </Alert>
              ) : null}
            </div>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={pending || !q || !chosen || !!noProviders}
            >
              {pending ? <Spinner /> : <SmartphoneIcon />}
              {pending ? "Sending…" : amount ? `Pay ${amount}` : "Pay"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
