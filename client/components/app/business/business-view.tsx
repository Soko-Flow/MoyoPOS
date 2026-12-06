"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CreditCardIcon, StoreIcon } from "lucide-react";
import { BusinessActivity } from "@/components/app/business/business-activity";
import {
  SubscriptionNotice,
  useSubscription,
} from "@/components/app/business/billing-section";
import {
  billingHref,
  businessHref,
  can,
  NotSet,
  roleLabel,
  Row,
  Section,
  typeLabel,
} from "@/components/app/business/business-parts";
import { BusinessSettings } from "@/components/app/business/business-settings";
import { CountryFlag } from "@/components/app/business/country-select";
import { TYPE_ICONS } from "@/components/app/business/create-business-form";
import { EstablishmentsSection } from "@/components/app/business/establishments-section";
import { TeamSection } from "@/components/app/business/team-section";
import { messageFor, ENTER } from "@/components/auth/shared";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { companiesApi, toApiError } from "@/lib/api";
import type { Company } from "@/lib/api";
import { CURRENCY_NAMES, countryInfo, timezoneLabel } from "@/lib/business";
import { needsPayment } from "@/lib/plans";
import { cn } from "@/lib/utils";

type Tab = "overview" | "locations" | "team" | "settings" | "activity";

export function BusinessView() {
  const router = useRouter();
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const [state, setState] = useState<{
    id: string;
    company?: Company;
    error?: { code: string; message: string };
  } | null>(null);

  useEffect(() => {
    let active = true;
    if (!id) return;
    companiesApi.get(id).then(
      (company) => {
        if (active) setState({ id, company });
      },
      (err) => {
        if (!active) return;
        const apiError = toApiError(err);
        setState({
          id,
          error: { code: apiError.code, message: messageFor(err) },
        });
      },
    );
    return () => {
      active = false;
    };
  }, [id]);

  const billing = useSubscription(id);

  const company = state?.id === id ? state.company : undefined;
  const error = state?.id === id ? state.error : undefined;
  // Owners of an unpaid business see only the way to pay. Staff keep
  // read-only access; the server enforces it either way.
  const isOwner = company?.role === "OWNER";
  const gated =
    isOwner &&
    !billing.loading &&
    !billing.error &&
    needsPayment(billing.subscription);

  const tabs: { value: Tab; label: string; show: boolean }[] = company
    ? [
        { value: "overview", label: "Overview", show: true },
        { value: "locations", label: "Locations", show: true },
        {
          value: "team",
          label: "Team",
          show: can(company, "members.manage"),
        },
        {
          value: "settings",
          label: "Settings",
          show: can(company, "company.settings"),
        },
        {
          value: "activity",
          label: "Activity",
          show: can(company, "audit.view"),
        },
      ]
    : [];
  const visible = tabs.filter((t) => t.show).map((t) => t.value);
  const requested = params.get("tab") as Tab | null;
  const tab: Tab =
    requested && visible.includes(requested) ? requested : "overview";

  function selectTab(next: Tab) {
    router.replace(businessHref(id, next === "overview" ? undefined : next), {
      scroll: false,
    });
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-6 py-10">
      {!id || error ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <StoreIcon />
            </EmptyMedia>
            <EmptyTitle>
              {error?.code === "COMPANY_SUSPENDED"
                ? "This business is suspended"
                : "Business not found"}
            </EmptyTitle>
            <EmptyDescription>
              {error?.message ??
                "This business doesn't exist or you're not a member."}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link
              href="/app/"
              className={buttonVariants({ variant: "outline" })}
            >
              Back to home
            </Link>
          </EmptyContent>
        </Empty>
      ) : !company || (isOwner && billing.loading) ? (
        <div className="flex flex-col gap-6">
          <div className="flex items-center gap-4">
            <Skeleton className="size-12" />
            <div className="flex flex-col gap-2">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-4 w-32" />
            </div>
          </div>
          <Skeleton className="h-64 w-full" />
        </div>
      ) : gated ? (
        <div className={cn("flex flex-col gap-8", ENTER)}>
          <Header company={company} />
          <PayToContinue
            company={company}
            hasPlan={Boolean(billing.subscription)}
          />
        </div>
      ) : (
        <div className={cn("flex flex-col gap-8", ENTER)}>
          <Header company={company} />

          <SubscriptionNotice
            company={company}
            subscription={billing.subscription}
            onOpenBilling={() => router.push(billingHref(company.id))}
          />

          <Tabs value={tab} onValueChange={(value) => selectTab(value as Tab)}>
            <TabsList variant="line" className="w-full justify-start border-b">
              {tabs
                .filter((t) => t.show)
                .map((t) => (
                  <TabsTrigger
                    key={t.value}
                    value={t.value}
                    className="flex-none px-3"
                  >
                    {t.label}
                  </TabsTrigger>
                ))}
            </TabsList>

            <TabsContent value="overview" className="pt-6">
              <Overview company={company} onOpenTab={selectTab} />
            </TabsContent>
            <TabsContent value="locations" className="pt-6">
              <EstablishmentsSection
                company={company}
                subscription={billing.subscription}
              />
            </TabsContent>
            {can(company, "members.manage") ? (
              <TabsContent value="team" className="pt-6">
                <TeamSection
                  company={company}
                  subscription={billing.subscription}
                />
              </TabsContent>
            ) : null}
            {can(company, "company.settings") ? (
              <TabsContent value="settings" className="pt-6">
                <BusinessSettings
                  company={company}
                  onSaved={(next) => setState({ id, company: next })}
                />
              </TabsContent>
            ) : null}
            {can(company, "audit.view") ? (
              <TabsContent value="activity" className="pt-6">
                <BusinessActivity company={company} />
              </TabsContent>
            ) : null}
          </Tabs>
        </div>
      )}
    </div>
  );
}

function PayToContinue({
  company,
  hasPlan,
}: {
  company: Company;
  hasPlan: boolean;
}) {
  return (
    <Empty className="border border-dashed">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <CreditCardIcon />
        </EmptyMedia>
        <EmptyTitle>
          {hasPlan ? "Pay to continue" : "Choose a plan to continue"}
        </EmptyTitle>
        <EmptyDescription>
          {hasPlan
            ? `The trial or grace period for ${company.name} has ended. Pay for your plan to open it again. Your data is kept, and your team can still view it.`
            : `${company.name} has no plan yet. Choose one to start using it.`}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Link href={billingHref(company.id)} className={buttonVariants()}>
          Go to billing
        </Link>
      </EmptyContent>
    </Empty>
  );
}

function Header({ company }: { company: Company }) {
  const Icon = TYPE_ICONS[company.businessType] ?? StoreIcon;
  return (
    <div className="flex items-center gap-4">
      <span className="flex size-12 shrink-0 items-center justify-center border bg-muted/40">
        <Icon className="size-6" />
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex items-center gap-2">
          <h1 className="truncate text-2xl font-semibold tracking-tight">
            {company.name}
          </h1>
          {company.status === "SUSPENDED" ? (
            <Badge variant="destructive">Suspended</Badge>
          ) : null}
        </div>
        <p className="text-sm text-muted-foreground">
          {typeLabel(company.businessType)} · {company.city} ·{" "}
          {company.role === "OWNER"
            ? "You're the owner"
            : `Your role: ${roleLabel(company.role)}`}
        </p>
      </div>
    </div>
  );
}

function Overview({
  company,
  onOpenTab,
}: {
  company: Company;
  onOpenTab: (tab: Tab) => void;
}) {
  const country = countryInfo(company.country);
  const created = new Intl.DateTimeFormat("en-US", {
    dateStyle: "long",
  }).format(new Date(company.createdAt));
  const editable = can(company, "company.settings");

  return (
    <div className="flex flex-col gap-10">
      <Section
        title="Business details"
        action={
          editable ? (
            <button
              type="button"
              onClick={() => onOpenTab("settings")}
              className="text-xs underline-offset-4 hover:underline"
            >
              Edit
            </button>
          ) : null
        }
      >
        <Row label="Type">{typeLabel(company.businessType)}</Row>
        <Row label="Country">
          {country ? (
            <span className="inline-flex items-center gap-1.5">
              <CountryFlag code={country.code} size={14} />
              {country.name}
            </span>
          ) : (
            company.country
          )}
        </Row>
        <Row label="City">{company.city}</Row>
        <Row label="Address">{company.address ?? <NotSet />}</Row>
        <Row label="Time zone">{timezoneLabel(company.timezone)}</Row>
        <Row label="Created">{created}</Row>
      </Section>

      <Section title="Contact">
        <Row label="Email">{company.contactEmail ?? <NotSet />}</Row>
        <Row label="Phone">{company.contactPhone ?? <NotSet />}</Row>
      </Section>

      <Section
        title="Currency"
        description="Prices, sales and reports use the main currency."
      >
        <Row label="Main currency">
          {CURRENCY_NAMES[company.currency]} ({company.currency})
        </Row>
        <Row label="Also accepts">
          {company.secondaryCurrencies.length ? (
            company.secondaryCurrencies.join(", ")
          ) : (
            <NotSet />
          )}
        </Row>
      </Section>
    </div>
  );
}
