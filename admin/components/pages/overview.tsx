"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { EventsTable } from "@/components/admin/events-table";
import { LoadError, Page, Section } from "@/components/admin/parts";
import { Skeleton } from "@/components/ui/skeleton";
import {
  campaignsApi,
  paymentsApi,
  plansApi,
  ratesApi,
  securityApi,
  usersApi,
} from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useResource } from "@/lib/use-resource";

function Stat({
  label,
  value,
  href,
  hint,
}: {
  label: string;
  value: number | undefined;
  href: string;
  hint?: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="flex flex-col gap-1 bg-card px-4 py-3 transition-colors hover:bg-muted/50"
    >
      <span className="text-xs text-muted-foreground">{label}</span>
      {value === undefined ? (
        <Skeleton className="h-7 w-16" />
      ) : (
        <span className="text-2xl font-semibold tabular-nums">
          {formatNumber(value)}
        </span>
      )}
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </Link>
  );
}

const total = (page: { meta: { total: number } } | undefined) => page?.meta.total;

export function Overview() {
  const users = useResource("o:users", () => usersApi.list({ limit: 1 }));
  const suspended = useResource("o:suspended", () =>
    usersApi.list({ limit: 1, status: "SUSPENDED" }),
  );
  const admins = useResource("o:admins", () =>
    usersApi.list({ limit: 1, role: "SYSTEM_ADMIN" }),
  );
  const critical = useResource("o:critical", () =>
    securityApi.events({ limit: 10, level: "CRITICAL" }),
  );
  const pending = useResource("o:pending", () =>
    paymentsApi.list({ limit: 1, status: "IN_RECONCILIATION" }),
  );
  const scheduled = useResource("o:scheduled", () =>
    campaignsApi.list({ limit: 1, status: "SCHEDULED" }),
  );
  const plans = useResource("o:plans", () => plansApi.list("ACTIVE"));
  const rates = useResource("o:rates", () => ratesApi.list());
  const options = useResource("o:options", () => ratesApi.options());

  const missingRates =
    options.data && rates.data
      ? options.data.countries.filter(
          (c) => !rates.data!.some((r) => r.country === c.code),
        ).length
      : undefined;

  return (
    <Page title="Overview" description="The state of Moyo at a glance." wide>
      <div className="grid gap-px border bg-border sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Users" value={total(users.data)} href="/users/" />
        <Stat label="Suspended" value={total(suspended.data)} href="/users/" />
        <Stat label="System admins" value={total(admins.data)} href="/users/" />
        <Stat label="Active plans" value={plans.data?.length} href="/plans/" />
        <Stat
          label="Countries without a rate"
          value={missingRates}
          href="/exchange-rates/"
          hint="Companies there can't pay"
        />
        <Stat
          label="Payments in reconciliation"
          value={total(pending.data)}
          href="/payments/"
        />
        <Stat
          label="Scheduled campaigns"
          value={total(scheduled.data)}
          href="/campaigns/"
        />
        <Stat
          label="Critical security events"
          value={total(critical.data)}
          href="/security-log/"
        />
      </div>

      <Section
        title="Latest critical events"
        description="Token reuse, tampered approvals and non-admins calling admin routes."
        bare
      >
        {critical.error ? (
          <LoadError error={critical.error} onRetry={critical.reload} />
        ) : null}
        <EventsTable
          events={critical.data?.items ?? []}
          loading={critical.loading}
        />
      </Section>
    </Page>
  );
}
