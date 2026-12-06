"use client";

import { useState } from "react";
import Link from "next/link";
import { PlusIcon, StarIcon } from "lucide-react";
import {
  LoadError,
  Page,
  Section,
  StatusBadge,
  TableFrame,
  TableState,
} from "@/components/admin/parts";
import { buttonVariants } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { plansApi } from "@/lib/api";
import { formatUsd } from "@/lib/format";
import { useResource } from "@/lib/use-resource";

export const planHref = (id: string) =>
  `/plans/view/?id=${encodeURIComponent(id)}`;

type Filter = "ACTIVE" | "ARCHIVED" | "ALL";

export function PlansList() {
  const [filter, setFilter] = useState<Filter>("ACTIVE");
  const plans = useResource(`plans:${filter}`, () =>
    plansApi.list(filter === "ALL" ? undefined : filter),
  );
  const catalogue = useResource("limits", () => plansApi.limits());
  const items = plans.data ?? [];

  return (
    <Page
      title="Plans"
      description="Subscription plans. Prices are in US dollars; companies pay in their own currency at the exchange rate."
      wide
      actions={
        <Link href="/plans/new/" className={buttonVariants()}>
          <PlusIcon />
          New plan
        </Link>
      }
    >
      <Tabs value={filter} onValueChange={(value) => setFilter(value as Filter)}>
        <TabsList>
          <TabsTrigger value="ACTIVE">Active</TabsTrigger>
          <TabsTrigger value="ARCHIVED">Archived</TabsTrigger>
          <TabsTrigger value="ALL">All</TabsTrigger>
        </TabsList>
      </Tabs>

      {plans.error ? <LoadError error={plans.error} onRetry={plans.reload} /> : null}

      <TableFrame>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Plan</TableHead>
              <TableHead>Monthly</TableHead>
              <TableHead>Yearly</TableHead>
              <TableHead>Trial</TableHead>
              <TableHead>Visibility</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Order</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 ? (
              <TableState columns={7} loading={plans.loading} empty="No plans." />
            ) : (
              items.map((plan) => (
                <TableRow key={plan.id}>
                  <TableCell>
                    <Link
                      href={planHref(plan.id)}
                      className="flex flex-col hover:underline"
                    >
                      <span className="flex items-center gap-1.5 font-medium">
                        {plan.name}
                        {plan.highlighted ? <StarIcon className="size-3" /> : null}
                      </span>
                      <span className="font-mono text-muted-foreground">
                        {plan.key}
                      </span>
                    </Link>
                  </TableCell>
                  <TableCell>{formatUsd(plan.monthlyPrice)}</TableCell>
                  <TableCell>{formatUsd(plan.yearlyPrice)}</TableCell>
                  <TableCell>
                    {plan.trialDays ? `${plan.trialDays} days` : "—"}
                  </TableCell>
                  <TableCell>{plan.isPublic ? "Public" : "Hidden"}</TableCell>
                  <TableCell>
                    <StatusBadge value={plan.status} />
                  </TableCell>
                  <TableCell>{plan.sortOrder}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableFrame>

      <Section
        title="Limit catalogue"
        description="What a plan can limit. A plan that doesn't set a limit gets its default."
        bare
      >
        {catalogue.error ? (
          <LoadError error={catalogue.error} onRetry={catalogue.reload} />
        ) : null}
        <TableFrame>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Key</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Default</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(catalogue.data ?? []).length === 0 ? (
                <TableState columns={4} loading={catalogue.loading} empty="—" />
              ) : (
                catalogue.data!.map((limit) => (
                  <TableRow key={limit.key}>
                    <TableCell className="font-mono">{limit.key}</TableCell>
                    <TableCell>{limit.type === "count" ? "Count" : "Feature"}</TableCell>
                    <TableCell className="whitespace-normal">
                      {limit.description}
                    </TableCell>
                    <TableCell>
                      {limit.type === "feature"
                        ? limit.default
                          ? "On"
                          : "Off"
                        : limit.default === null
                          ? "Unlimited"
                          : String(limit.default)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableFrame>
      </Section>
    </Page>
  );
}
