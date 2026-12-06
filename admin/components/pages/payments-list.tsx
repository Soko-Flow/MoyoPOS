"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import {
  FilterField,
  Filters,
  LoadError,
  Page,
  Pager,
  StatusBadge,
  TableFrame,
  TableState,
} from "@/components/admin/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { paymentsApi } from "@/lib/api";
import type { PaymentKind, PaymentQuery, PaymentStatus } from "@/lib/api";
import {
  dayBound,
  formatDateTime,
  formatMoney,
  humanize,
  shortId,
} from "@/lib/format";
import { useResource } from "@/lib/use-resource";

export const paymentHref = (id: string) =>
  `/payments/view/?id=${encodeURIComponent(id)}`;

const STATUSES: PaymentStatus[] = [
  "CREATED",
  "ACCEPTED",
  "ENQUEUED",
  "PROCESSING",
  "IN_RECONCILIATION",
  "COMPLETED",
  "FAILED",
  "REJECTED",
];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function PaymentsList() {
  const [query, setQuery] = useState<PaymentQuery>({ page: 1, limit: 25 });
  const [draft, setDraft] = useState({ companyId: "", from: "", to: "" });
  const [draftError, setDraftError] = useState<string | null>(null);
  const payments = useResource(JSON.stringify(query), () =>
    paymentsApi.list(query),
  );
  const update = (patch: Partial<PaymentQuery>) =>
    setQuery((q) => ({ ...q, page: 1, ...patch }));

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const companyId = draft.companyId.trim();
    if (companyId && !UUID.test(companyId)) {
      setDraftError("A company id is a UUID.");
      return;
    }
    if (draft.from && draft.to && draft.from > draft.to) {
      setDraftError("'From' must be before 'to'.");
      return;
    }
    setDraftError(null);
    update({
      companyId: companyId || undefined,
      from: dayBound(draft.from, false),
      to: dayBound(draft.to, true),
    });
  }

  const items = payments.data?.items ?? [];

  return (
    <Page
      title="Payments"
      description="Mobile money payments through pawaPay: subscriptions on the platform account and sales on companies' own accounts."
      wide
    >
      <form onSubmit={apply} className="flex flex-col gap-3">
        <Filters>
          <FilterField label="Status" htmlFor="p-status">
            <NativeSelect
              id="p-status"
              value={query.status ?? ""}
              onChange={(e) =>
                update({ status: (e.target.value || undefined) as PaymentStatus })
              }
            >
              <NativeSelectOption value="">Any status</NativeSelectOption>
              {STATUSES.map((s) => (
                <NativeSelectOption key={s} value={s}>
                  {humanize(s)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </FilterField>
          <FilterField label="Kind" htmlFor="p-kind">
            <NativeSelect
              id="p-kind"
              value={query.kind ?? ""}
              onChange={(e) =>
                update({ kind: (e.target.value || undefined) as PaymentKind })
              }
            >
              <NativeSelectOption value="">Any kind</NativeSelectOption>
              <NativeSelectOption value="DEPOSIT">Deposit</NativeSelectOption>
              <NativeSelectOption value="REFUND">Refund</NativeSelectOption>
              <NativeSelectOption value="PAYOUT">Payout</NativeSelectOption>
            </NativeSelect>
          </FilterField>
          <FilterField label="Account" htmlFor="p-account">
            <NativeSelect
              id="p-account"
              value={query.account ?? ""}
              onChange={(e) =>
                update({
                  account: (e.target.value || undefined) as
                    | "PLATFORM"
                    | "COMPANY",
                })
              }
            >
              <NativeSelectOption value="">Any account</NativeSelectOption>
              <NativeSelectOption value="PLATFORM">Platform</NativeSelectOption>
              <NativeSelectOption value="COMPANY">Company</NativeSelectOption>
            </NativeSelect>
          </FilterField>
        </Filters>
        <Filters>
          <FilterField label="Company id" htmlFor="p-company">
            <Input
              id="p-company"
              className="w-72 font-mono"
              value={draft.companyId}
              onChange={(e) => setDraft((d) => ({ ...d, companyId: e.target.value }))}
            />
          </FilterField>
          <FilterField label="From" htmlFor="p-from">
            <Input
              id="p-from"
              type="date"
              value={draft.from}
              onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))}
            />
          </FilterField>
          <FilterField label="To" htmlFor="p-to">
            <Input
              id="p-to"
              type="date"
              value={draft.to}
              onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))}
            />
          </FilterField>
          <Button type="submit" variant="outline">
            Apply
          </Button>
        </Filters>
        {draftError ? <p className="text-xs text-destructive">{draftError}</p> : null}
      </form>

      {payments.error ? (
        <LoadError error={payments.error} onRetry={payments.reload} />
      ) : null}

      <TableFrame>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Payment</TableHead>
              <TableHead>Amount</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Purpose</TableHead>
              <TableHead>Account</TableHead>
              <TableHead>Provider</TableHead>
              <TableHead>Created</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 ? (
              <TableState
                columns={7}
                loading={payments.loading}
                empty="No payments match these filters."
              />
            ) : (
              items.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <Link
                      href={paymentHref(p.id)}
                      className="flex flex-col hover:underline"
                    >
                      <span className="font-medium">{humanize(p.kind)}</span>
                      <span className="font-mono text-muted-foreground">
                        {shortId(p.id)}
                      </span>
                    </Link>
                  </TableCell>
                  <TableCell className="font-mono">
                    {formatMoney(p.amount, p.currency)}
                  </TableCell>
                  <TableCell>
                    <StatusBadge value={p.status} />
                  </TableCell>
                  <TableCell>{humanize(p.purpose)}</TableCell>
                  <TableCell>
                    {humanize(p.account)} · {humanize(p.environment)}
                  </TableCell>
                  <TableCell>{p.provider ?? "—"}</TableCell>
                  <TableCell>{formatDateTime(p.createdAt)}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableFrame>
      <Pager
        meta={payments.data?.meta}
        loading={payments.loading}
        onPage={(page) => setQuery((q) => ({ ...q, page }))}
      />
    </Page>
  );
}
