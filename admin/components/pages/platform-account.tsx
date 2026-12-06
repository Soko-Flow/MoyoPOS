"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import {
  FilterField,
  Filters,
  LoadError,
  Mono,
  Page,
  Row,
  Section,
  TableFrame,
  TableState,
} from "@/components/admin/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { paymentsApi } from "@/lib/api";
import { dayBound, formatMoney, formatNumber, humanize } from "@/lib/format";
import { useResource } from "@/lib/use-resource";

type Balance = {
  country?: string;
  currency?: string;
  balance?: string | number;
  provider?: string;
};

/** pawaPay's v2 answer is { balances: [...] }; accept a bare array too. */
function balancesFrom(data: unknown): Balance[] | null {
  if (Array.isArray(data)) return data as Balance[];
  const list = (data as { balances?: unknown } | null)?.balances;
  return Array.isArray(list) ? (list as Balance[]) : null;
}

export function PlatformAccount() {
  const [range, setRange] = useState<{ from?: string; to?: string }>({});
  const [draft, setDraft] = useState({ from: "", to: "" });
  const ledger = useResource(`ledger:${JSON.stringify(range)}`, () =>
    paymentsApi.ledger(range),
  );
  const balances = useResource("balances", () => paymentsApi.walletBalances());
  const callbacks = useResource("callbacks", () => paymentsApi.callbackUrls());

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRange({
      from: dayBound(draft.from, false),
      to: dayBound(draft.to, true),
    });
  }

  const rows = ledger.data ?? [];
  const list = balancesFrom(balances.data);

  return (
    <Page
      title="Platform account"
      description="Moyo's own pawaPay account, which collects subscription payments."
      wide
    >
      <Section
        title="Ledger"
        description="Settled platform payments, summed by environment, currency and kind."
        bare
      >
        <form onSubmit={apply}>
          <Filters>
            <FilterField label="From" htmlFor="l-from">
              <Input
                id="l-from"
                type="date"
                value={draft.from}
                onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))}
              />
            </FilterField>
            <FilterField label="To" htmlFor="l-to">
              <Input
                id="l-to"
                type="date"
                value={draft.to}
                onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))}
              />
            </FilterField>
            <Button type="submit" variant="outline">
              Apply
            </Button>
          </Filters>
        </form>
        {ledger.error ? <LoadError error={ledger.error} onRetry={ledger.reload} /> : null}
        <TableFrame>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Environment</TableHead>
                <TableHead>Kind</TableHead>
                <TableHead>Currency</TableHead>
                <TableHead>Payments</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableState
                  columns={5}
                  loading={ledger.loading}
                  empty="Nothing settled in this period."
                />
              ) : (
                rows.map((r) => (
                  <TableRow key={`${r.environment}-${r.kind}-${r.currency}`}>
                    <TableCell>{humanize(r.environment)}</TableCell>
                    <TableCell>{humanize(r.kind)}</TableCell>
                    <TableCell>{r.currency}</TableCell>
                    <TableCell>{formatNumber(r.count)}</TableCell>
                    <TableCell className="text-right font-mono">
                      {formatMoney(r.amount, r.currency)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableFrame>
      </Section>

      <Section title="Wallet balances" description="Asked from pawaPay now." bare>
        {balances.error ? (
          <LoadError error={balances.error} onRetry={balances.reload} />
        ) : null}
        {list ? (
          <TableFrame>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Country</TableHead>
                  <TableHead>Provider</TableHead>
                  <TableHead>Currency</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.length === 0 ? (
                  <TableState columns={4} loading={false} empty="No wallets." />
                ) : (
                  list.map((b, i) => (
                    <TableRow key={i}>
                      <TableCell>{b.country ?? "—"}</TableCell>
                      <TableCell>{b.provider ?? "—"}</TableCell>
                      <TableCell>{b.currency ?? "—"}</TableCell>
                      <TableCell className="text-right font-mono">
                        {b.balance ?? "—"}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableFrame>
        ) : balances.data !== undefined ? (
          <pre className="overflow-x-auto border bg-card p-3 font-mono text-xs">
            {JSON.stringify(balances.data, null, 2)}
          </pre>
        ) : balances.loading ? (
          <TableFrame>
            <Table>
              <TableBody>
                <TableState columns={1} loading empty="" rows={3} />
              </TableBody>
            </Table>
          </TableFrame>
        ) : null}
      </Section>

      <Section
        title="Callback URLs"
        description="Set these in the pawaPay dashboard for the platform account."
      >
        {callbacks.error ? (
          <div className="p-4">
            <LoadError error={callbacks.error} onRetry={callbacks.reload} />
          </div>
        ) : callbacks.data === null ? (
          <Row label="Not available">Set PUBLIC_API_URL on the server.</Row>
        ) : (
          Object.entries(callbacks.data ?? {}).map(([kind, url]) => (
            <Row key={kind} label={humanize(kind)}>
              <Mono>{url}</Mono>
            </Row>
          ))
        )}
      </Section>
    </Page>
  );
}
