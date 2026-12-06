"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CreditCardIcon, PlusIcon } from "lucide-react";
import { ownedBusinesses } from "@/components/app/onboarding";
import {
  BillingSection,
  useSubscription,
} from "@/components/app/business/billing-section";
import { billingHref } from "@/components/app/business/business-parts";
import { useBusinesses } from "@/components/app/businesses";
import { messageFor, ENTER } from "@/components/auth/shared";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { companiesApi } from "@/lib/api";
import type { Company } from "@/lib/api";
import { cn } from "@/lib/utils";

/**
 * Billing for one business at a time: each business has its own plan. The
 * business id travels in the query string (/app/billing/?id=<id>); without
 * one, the first business the user owns is shown.
 */
export function BillingView() {
  const router = useRouter();
  const params = useSearchParams();
  const { businesses, reload } = useBusinesses();

  const list = businesses ?? [];
  const requested = params.get("id");
  const fallback = ownedBusinesses(businesses)[0] ?? list[0];
  const id =
    requested && list.some((b) => b.id === requested)
      ? requested
      : (fallback?.id ?? "");

  const [state, setState] = useState<{
    id: string;
    company?: Company;
    error?: string;
  } | null>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;
    companiesApi.get(id).then(
      (company) => {
        if (active) setState({ id, company });
      },
      (err) => {
        if (active) setState({ id, error: messageFor(err) });
      },
    );
    return () => {
      active = false;
    };
  }, [id]);

  const billing = useSubscription(id);
  const current = state?.id === id ? state : undefined;

  // After a payment the list (home banner, "Needs payment" badges) is stale:
  // refresh it when this page sees a different access level.
  const listed = list.find((b) => b.id === id)?.billing?.access;
  const access = billing.subscription?.access;
  useEffect(() => {
    if (access && listed && access !== listed) void reload();
  }, [access, listed, reload]);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-semibold tracking-tight">Billing</h1>
          <p className="text-sm text-muted-foreground">
            Each business has its own plan and payments. The plan sets how many
            locations and team members it can have.
          </p>
        </div>
        {list.length > 1 ? (
          <Field className="w-full max-w-64">
            <FieldLabel htmlFor="billing-business">Business</FieldLabel>
            <NativeSelect
              id="billing-business"
              value={id}
              onChange={(event) =>
                router.replace(billingHref(event.target.value), {
                  scroll: false,
                })
              }
            >
              {list.map((business) => (
                <NativeSelectOption key={business.id} value={business.id}>
                  {business.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        ) : null}
      </div>

      {businesses === null ? (
        <Skeleton className="h-64 w-full" />
      ) : list.length === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CreditCardIcon />
            </EmptyMedia>
            <EmptyTitle>No business yet</EmptyTitle>
            <EmptyDescription>
              Create your business and choose its plan to see billing here.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link href="/app/welcome/business/" className={buttonVariants()}>
              <PlusIcon />
              Create business
            </Link>
          </EmptyContent>
        </Empty>
      ) : current?.error ? (
        <p className="border bg-card px-4 py-3.5 text-xs text-destructive">
          {current.error}
        </p>
      ) : !current?.company ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className={cn("flex flex-col gap-8", ENTER)}>
          <BillingSection company={current.company} state={billing} />
        </div>
      )}
    </div>
  );
}
