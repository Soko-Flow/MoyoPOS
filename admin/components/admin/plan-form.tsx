"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { LimitDefinition, LimitValue, Plan, PlanInput } from "@/lib/api";
import { fieldErrors } from "@/lib/messages";

const KEY = /^[a-z][a-z0-9-]{1,31}$/;
const MONEY = /^\d{1,6}(\.\d{1,2})?$/;

type Text = {
  key: string;
  name: string;
  description: string;
  monthlyPrice: string;
  yearlyPrice: string;
  trialDays: string;
  sortOrder: string;
};

const FIELDS = [
  "key",
  "name",
  "description",
  "monthlyPrice",
  "yearlyPrice",
  "trialDays",
  "sortOrder",
  "limits",
] as const;
type Errors = Partial<Record<(typeof FIELDS)[number] | "form", string>>;

/** Values for a new plan or an edit; `key` is only sent when creating. */
export type PlanValues = PlanInput & { key: string };

export function PlanForm({
  plan,
  catalogue,
  submitLabel,
  onSubmit,
}: {
  plan?: Plan;
  catalogue: LimitDefinition[];
  submitLabel: string;
  /** Throws on failure. */
  onSubmit: (values: PlanValues) => Promise<void>;
}) {
  const [text, setText] = useState<Text>({
    key: plan?.key ?? "",
    name: plan?.name ?? "",
    description: plan?.description ?? "",
    monthlyPrice: plan ? String(plan.monthlyPrice) : "0",
    yearlyPrice:
      plan?.yearlyPrice === null || plan?.yearlyPrice === undefined
        ? ""
        : String(plan.yearlyPrice),
    trialDays: String(plan?.trialDays ?? 0),
    sortOrder: String(plan?.sortOrder ?? 0),
  });
  const [isPublic, setIsPublic] = useState(plan?.isPublic ?? true);
  const [highlighted, setHighlighted] = useState(plan?.highlighted ?? false);
  const [limits, setLimits] = useState<Record<string, LimitValue>>(() =>
    Object.fromEntries(
      catalogue.map((l) => [l.key, plan ? plan.limits[l.key] : l.default]),
    ),
  );
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  const set =
    (key: keyof Text) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setText((t) => ({ ...t, [key]: e.target.value }));

  function validate(): Errors {
    const next: Errors = {};
    if (!plan && !KEY.test(text.key.trim().toLowerCase()))
      next.key = "2 to 32 lowercase letters, digits or dashes, starting with a letter.";
    if (!text.name.trim()) next.name = "Give the plan a name.";
    if (!MONEY.test(text.monthlyPrice.trim()))
      next.monthlyPrice = "A dollar amount with at most 2 decimals.";
    if (text.yearlyPrice.trim() && !MONEY.test(text.yearlyPrice.trim()))
      next.yearlyPrice = "A dollar amount, or leave empty for no yearly price.";
    const trial = Number(text.trialDays);
    if (!Number.isInteger(trial) || trial < 0 || trial > 90)
      next.trialDays = "0 to 90 days.";
    const order = Number(text.sortOrder);
    if (!Number.isInteger(order) || order < 0 || order > 1000)
      next.sortOrder = "0 to 1000.";
    for (const def of catalogue) {
      const value = limits[def.key];
      if (
        def.type === "count" &&
        value !== null &&
        (!Number.isInteger(value) || (value as number) < 0)
      ) {
        next.limits = `${def.description}: a whole number, or unlimited.`;
      }
    }
    return next;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = validate();
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await onSubmit({
        key: text.key.trim().toLowerCase(),
        name: text.name.trim(),
        description: text.description.trim() || null,
        monthlyPrice: Number(text.monthlyPrice),
        yearlyPrice: text.yearlyPrice.trim() ? Number(text.yearlyPrice) : null,
        trialDays: Number(text.trialDays),
        sortOrder: Number(text.sortOrder),
        isPublic,
        highlighted,
        limits,
      });
    } catch (err) {
      setErrors(fieldErrors(err, FIELDS));
    } finally {
      setBusy(false);
    }
  }

  const counts = catalogue.filter((l) => l.type === "count");
  const features = catalogue.filter((l) => l.type === "feature");

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium">Plan</h2>
        <div className="border bg-card p-4">
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={!!errors.key}>
                <FieldLabel htmlFor="pf-key">Key</FieldLabel>
                <Input
                  id="pf-key"
                  className="font-mono"
                  maxLength={32}
                  value={text.key}
                  onChange={set("key")}
                  disabled={!!plan}
                />
                <FieldDescription>
                  {plan
                    ? "A plan's key can't change."
                    : "Used by the apps and the API, e.g. pro-monthly."}
                </FieldDescription>
                {errors.key ? <FieldError>{errors.key}</FieldError> : null}
              </Field>
              <Field data-invalid={!!errors.name}>
                <FieldLabel htmlFor="pf-name">Name</FieldLabel>
                <Input id="pf-name" maxLength={60} value={text.name} onChange={set("name")} />
                {errors.name ? <FieldError>{errors.name}</FieldError> : null}
              </Field>
            </div>
            <Field data-invalid={!!errors.description}>
              <FieldLabel htmlFor="pf-desc">Description (optional)</FieldLabel>
              <Textarea
                id="pf-desc"
                rows={2}
                maxLength={300}
                value={text.description}
                onChange={set("description")}
              />
              {errors.description ? (
                <FieldError>{errors.description}</FieldError>
              ) : null}
            </Field>
            <div className="grid gap-4 sm:grid-cols-4">
              <Field data-invalid={!!errors.monthlyPrice}>
                <FieldLabel htmlFor="pf-monthly">Monthly (USD)</FieldLabel>
                <Input
                  id="pf-monthly"
                  inputMode="decimal"
                  value={text.monthlyPrice}
                  onChange={set("monthlyPrice")}
                />
                {errors.monthlyPrice ? (
                  <FieldError>{errors.monthlyPrice}</FieldError>
                ) : null}
              </Field>
              <Field data-invalid={!!errors.yearlyPrice}>
                <FieldLabel htmlFor="pf-yearly">Yearly (USD)</FieldLabel>
                <Input
                  id="pf-yearly"
                  inputMode="decimal"
                  placeholder="None"
                  value={text.yearlyPrice}
                  onChange={set("yearlyPrice")}
                />
                {errors.yearlyPrice ? (
                  <FieldError>{errors.yearlyPrice}</FieldError>
                ) : null}
              </Field>
              <Field data-invalid={!!errors.trialDays}>
                <FieldLabel htmlFor="pf-trial">Trial days</FieldLabel>
                <Input
                  id="pf-trial"
                  inputMode="numeric"
                  value={text.trialDays}
                  onChange={set("trialDays")}
                />
                {errors.trialDays ? <FieldError>{errors.trialDays}</FieldError> : null}
              </Field>
              <Field data-invalid={!!errors.sortOrder}>
                <FieldLabel htmlFor="pf-order">Sort order</FieldLabel>
                <Input
                  id="pf-order"
                  inputMode="numeric"
                  value={text.sortOrder}
                  onChange={set("sortOrder")}
                />
                {errors.sortOrder ? <FieldError>{errors.sortOrder}</FieldError> : null}
              </Field>
            </div>
            {plan ? (
              <FieldDescription>
                Changing a price needs your approval. Existing subscriptions
                pay the new price from their next invoice.
              </FieldDescription>
            ) : null}
            <div className="flex flex-wrap gap-6">
              <label className="flex items-center gap-2 text-xs">
                <Switch checked={isPublic} onCheckedChange={setIsPublic} />
                Shown on the public plans list
              </label>
              <label className="flex items-center gap-2 text-xs">
                <Switch checked={highlighted} onCheckedChange={setHighlighted} />
                Highlighted
              </label>
            </div>
          </FieldGroup>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-medium">Limits</h2>
        <div className="divide-y border bg-card">
          {counts.map((def) => {
            const value = limits[def.key];
            const unlimited = value === null;
            return (
              <div
                key={def.key}
                className="flex flex-wrap items-center justify-between gap-4 px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium">{def.description}</div>
                  <div className="font-mono text-xs text-muted-foreground">
                    {def.key}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Input
                    aria-label={def.description}
                    inputMode="numeric"
                    className="w-28"
                    disabled={unlimited}
                    value={unlimited ? "" : String(value ?? 0)}
                    onChange={(e) =>
                      setLimits((l) => ({
                        ...l,
                        [def.key]:
                          e.target.value === "" ? 0 : Number(e.target.value),
                      }))
                    }
                  />
                  <label className="flex items-center gap-2 text-xs">
                    <Checkbox
                      checked={unlimited}
                      onCheckedChange={(checked) =>
                        setLimits((l) => ({
                          ...l,
                          [def.key]: checked
                            ? null
                            : typeof def.default === "number"
                              ? def.default
                              : 0,
                        }))
                      }
                    />
                    Unlimited
                  </label>
                </div>
              </div>
            );
          })}
          {features.map((def) => (
            <label
              key={def.key}
              className="flex items-center justify-between gap-4 px-4 py-3"
            >
              <div className="min-w-0">
                <div className="text-sm font-medium">{def.description}</div>
                <div className="font-mono text-xs text-muted-foreground">
                  {def.key}
                </div>
              </div>
              <Switch
                checked={limits[def.key] === true}
                onCheckedChange={(checked) =>
                  setLimits((l) => ({ ...l, [def.key]: checked }))
                }
              />
            </label>
          ))}
        </div>
        {errors.limits ? <FieldError>{errors.limits}</FieldError> : null}
      </section>

      {errors.form ? <FieldError>{errors.form}</FieldError> : null}
      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>
          {busy ? <Spinner /> : null}
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
