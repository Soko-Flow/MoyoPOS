"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { PencilIcon } from "lucide-react";
import { useGuard } from "@/components/admin/guard";
import {
  Feedback,
  LoadError,
  Page,
  TableFrame,
  TableState,
} from "@/components/admin/parts";
import { Button } from "@/components/ui/button";
import {
  Dialog,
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
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ratesApi } from "@/lib/api";
import type { ExchangeRate } from "@/lib/api";
import { countryName, formatDateTime } from "@/lib/format";
import { fieldErrors } from "@/lib/messages";
import { useResource } from "@/lib/use-resource";

const RATE = /^\d{1,13}(\.\d{1,6})?$/;

type Editing = { country: string; currencies: string[]; current?: ExchangeRate };

export function ExchangeRates() {
  const rates = useResource("rates", () => ratesApi.list());
  const options = useResource("options", () => ratesApi.options());
  const [editing, setEditing] = useState<Editing | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const byCountry = new Map((rates.data ?? []).map((r) => [r.country, r]));
  const countries = (options.data?.countries ?? [])
    .map((c) => ({
      code: c.code,
      currencies: c.currencies.filter((cur) => cur !== "USD"),
    }))
    .sort((a, b) => countryName(a.code).localeCompare(countryName(b.code)));

  const loading = rates.loading || options.loading;
  const error = rates.error ?? options.error;

  return (
    <Page
      title="Exchange rates"
      description="Local currency units per 1 US dollar. Subscriptions in each country are priced with this rate. Changing one needs your approval."
      wide
    >
      <Feedback notice={notice} />
      {error ? (
        <LoadError
          error={error}
          onRetry={() => {
            rates.reload();
            options.reload();
          }}
        />
      ) : null}
      <TableFrame>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Country</TableHead>
              <TableHead>Rate</TableHead>
              <TableHead>Updated</TableHead>
              <TableHead>By</TableHead>
              <TableHead className="w-24" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {countries.length === 0 ? (
              <TableState columns={5} loading={loading} empty="No countries." />
            ) : (
              countries.map((c) => {
                const rate = byCountry.get(c.code);
                return (
                  <TableRow key={c.code}>
                    <TableCell>
                      <span className="font-medium">{countryName(c.code)}</span>{" "}
                      <span className="text-muted-foreground">{c.code}</span>
                    </TableCell>
                    <TableCell>
                      {rate ? (
                        <span className="font-mono">
                          1 USD = {rate.rate} {rate.currency}
                        </span>
                      ) : (
                        <span className="text-destructive">Not set</span>
                      )}
                    </TableCell>
                    <TableCell>{formatDateTime(rate?.updatedAt)}</TableCell>
                    <TableCell>{rate?.updatedBy?.name ?? "—"}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setEditing({
                            country: c.code,
                            currencies: c.currencies,
                            current: rate,
                          })
                        }
                      >
                        <PencilIcon />
                        Set
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </TableFrame>

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        <DialogContent>
          {editing ? (
            <RateForm
              editing={editing}
              onClose={() => setEditing(null)}
              onSaved={(saved) => {
                setEditing(null);
                setNotice(
                  `${countryName(saved.country)}: 1 USD = ${saved.rate} ${saved.currency}.`,
                );
                rates.reload();
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </Page>
  );
}

function RateForm({
  editing,
  onClose,
  onSaved,
}: {
  editing: Editing;
  onClose: () => void;
  onSaved: (rate: ExchangeRate) => void;
}) {
  const guard = useGuard();
  const [currency, setCurrency] = useState(
    editing.current?.currency ?? editing.currencies[0] ?? "",
  );
  const [rate, setRate] = useState(editing.current?.rate ?? "");
  const [errors, setErrors] = useState<
    Partial<Record<"currency" | "rate" | "form", string>>
  >({});
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = rate.trim();
    if (!RATE.test(value) || Number(value) <= 0) {
      setErrors({ rate: "A positive number with at most 6 decimals." });
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      // The dialog stays open behind the approval prompt.
      const saved = await guard((approvalId) =>
        ratesApi.set(editing.country, {
          currency,
          rate: value,
          ...(approvalId && { approvalId }),
        }),
      );
      onSaved(saved);
    } catch (err) {
      setErrors(fieldErrors(err, ["currency", "rate"] as const));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={submit}>
      <DialogHeader>
        <DialogTitle>Exchange rate for {countryName(editing.country)}</DialogTitle>
        <DialogDescription>
          {editing.current
            ? `Now 1 USD = ${editing.current.rate} ${editing.current.currency}.`
            : "No rate yet: companies here can't pay for a plan until one is set."}
        </DialogDescription>
      </DialogHeader>
      <div className="p-4">
        <FieldGroup>
          <Field data-invalid={!!errors.currency}>
            <FieldLabel htmlFor="rate-currency">Currency</FieldLabel>
            <NativeSelect
              id="rate-currency"
              className="w-full"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
            >
              {editing.currencies.map((c) => (
                <NativeSelectOption key={c} value={c}>
                  {c}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            {errors.currency ? <FieldError>{errors.currency}</FieldError> : null}
          </Field>
          <Field data-invalid={!!errors.rate}>
            <FieldLabel htmlFor="rate-value">
              {currency} per 1 USD
            </FieldLabel>
            <Input
              id="rate-value"
              inputMode="decimal"
              className="font-mono"
              autoFocus
              value={rate}
              onChange={(e) => setRate(e.target.value)}
            />
            <FieldDescription>Up to 6 decimals.</FieldDescription>
            {errors.rate ? <FieldError>{errors.rate}</FieldError> : null}
          </Field>
          {errors.form ? <FieldError>{errors.form}</FieldError> : null}
        </FieldGroup>
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? <Spinner /> : null}
          Save rate
        </Button>
      </DialogFooter>
    </form>
  );
}
