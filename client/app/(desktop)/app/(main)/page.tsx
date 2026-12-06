"use client";

import { useState } from "react";
import Link from "next/link";
import {
  CreditCardIcon,
  LockKeyholeIcon,
  PlusIcon,
  SearchIcon,
  SparklesIcon,
  Store,
  StoreIcon,
  TriangleAlertIcon,
} from "lucide-react";
import {
  billingHref,
  businessHref,
} from "@/components/app/business/business-parts";
import { useBusinesses } from "@/components/app/businesses";
import { useMe } from "@/components/app/me";
import { useQuickSearch } from "@/components/app/quick-search";
import { ENTER } from "@/components/auth/shared";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Skeleton } from "@/components/ui/skeleton";
import { clearSignInNotice, getSignInNotice } from "@/lib/auth-flow";
import { needsPayment } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";

export default function DesktopHome() {
  const me = useMe();
  const openSearch = useQuickSearch();
  const [notice, setNotice] = useState(getSignInNotice);
  const firstName = me?.name.trim().split(/\s+/)[0];
  const left = notice?.recoveryCodesRemaining;

  const router = useRouter();
  const { businesses } = useBusinesses();
  const unpaid = (businesses ?? []).filter(
    (b) => b.role === "OWNER" && needsPayment(b.billing),
  );

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col items-center gap-8 px-6 py-12 lg:py-16">
      {unpaid.length > 0 ? (
        <Alert variant="destructive" className="max-w-3xl">
          <CreditCardIcon />
          <AlertTitle>{unpaid[0].name} needs payment</AlertTitle>
          <AlertDescription>
            Its trial or grace period is over, so it&apos;s closed until you
            pay. Your data is kept.
            <Link
              href={billingHref(unpaid[0].id)}
              className={buttonVariants({
                variant: "link",
                size: "sm",
                className: "px-0",
              })}
            >
              Go to billing
            </Link>
          </AlertDescription>
        </Alert>
      ) : null}
      {left !== undefined ? (
        <Alert className="max-w-3xl">
          <TriangleAlertIcon />
          <AlertTitle>
            {left === 0
              ? "That was your last backup code"
              : `You have ${left} backup code${left === 1 ? "" : "s"} left`}
          </AlertTitle>
          <AlertDescription>
            Make a new set of backup codes soon so you don&apos;t get locked
            out.
            <Button
              variant="link"
              size="sm"
              className="px-0"
              onClick={() => {
                clearSignInNotice();
                setNotice(null);
              }}
            >
              Dismiss
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <div
        className={cn("flex flex-col items-center gap-5 text-center", ENTER)}
      >
        <span className="inline-flex items-center gap-2 border bg-background px-3 py-1 text-xs">
          <SparklesIcon className="size-3.5" />
          {firstName ? `Welcome, ${firstName}` : "Welcome to MoyoPOS"}
        </span>
        <h1 className="text-3xl font-semibold tracking-tight">
          Ready to sell today?
        </h1>
      </div>

      <button
        type="button"
        onClick={openSearch}
        className={cn(
          "flex h-11 w-full max-w-3xl items-center gap-3 border bg-background px-3 text-sm text-muted-foreground ring-4 ring-muted transition-colors hover:border-ring dark:bg-input/30",
          ENTER,
        )}
      >
        <SearchIcon className="size-4" />
        <span className="flex-1 text-left">Search MoyoPOS</span>
        <KbdGroup>
          <Kbd>Ctrl</Kbd>
          <Kbd>K</Kbd>
        </KbdGroup>
      </button>

      <div className={cn("grid w-full gap-4 md:grid-cols-3", ENTER)}>
        {businesses && businesses.length > 0 ? (
          <HomeCard
            art={<StoreArt />}
            title={businesses[0].name}
            description="Your business is set up. Open it to manage its details and locations."
            action={
              <Link
                href={businessHref(businesses[0].id)}
                className={buttonVariants({ variant: "outline" })}
              >
                <Store />
                Open business
              </Link>
            }
          />
        ) : (
          <HomeCard
            art={<StoreArt />}
            title="Set up your business"
            description="Add your shop, restaurant or hotel with its currency, taxes and receipt details."
            action={
              businesses ? (
                <Button
                  variant="outline"
                  onClick={() => router.push("/app/welcome/business/")}
                >
                  <Store /> Create business
                </Button>
              ) : (
                <Skeleton className="h-8 w-36" />
              )
            }
          />
        )}
        <HomeCard
          art={<ProductsArt />}
          title="Add your products"
          description="Build your catalogue with prices and stock so you can start selling at the till."
          action={<Input placeholder="Type a product name… (soon)" disabled />}
        />
        <HomeCard
          art={<SecurityArt />}
          title="Secure your account"
          description="Add a passkey or turn on two-factor authentication to keep your sales and money safe."
          action={
            <Link
              href="/app/settings/"
              className={buttonVariants({ variant: "outline" })}
            >
              Secure your account
            </Link>
          }
        />
      </div>
    </div>
  );
}

function HomeCard({
  art,
  title,
  description,
  action,
}: {
  art: React.ReactNode;
  title: string;
  description: string;
  action: React.ReactNode;
}) {
  return (
    <div className="flex flex-col border bg-card p-2 transition-colors hover:border-ring/60">
      <div className="flex h-44 items-center justify-center border border-dashed bg-muted/40">
        {art}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3 pt-4">
        <h2 className="text-sm font-medium">{title}</h2>
        <p className="text-xs text-muted-foreground">{description}</p>
        <div className="mt-auto pt-4">{action}</div>
      </div>
    </div>
  );
}

function StoreArt() {
  return (
    <div className="flex size-16 items-center justify-center border bg-background shadow-xs">
      <StoreIcon className="size-7" />
    </div>
  );
}

function ProductsArt() {
  const row = (strong: boolean) => (
    <div
      className={cn(
        "flex w-4/5 items-center gap-2 border bg-background px-3 py-2",
        strong && "shadow-xs",
      )}
    >
      <span
        className={cn(
          "size-3 rounded-full",
          strong ? "bg-primary/50" : "bg-primary/20",
        )}
      />
      <span className="h-2 flex-1 bg-muted-foreground/20" />
      <span className="h-2 w-8 bg-muted-foreground/10" />
      <PlusIcon
        className={cn("size-3.5", !strong && "text-muted-foreground")}
      />
    </div>
  );
  return (
    <div className="flex w-full flex-col items-center gap-2">
      {row(false)}
      {row(true)}
    </div>
  );
}

function SecurityArt() {
  return (
    <div className="w-3/4 border bg-background shadow-xs">
      <div className="flex gap-1 border-b px-2 py-1.5">
        <span className="size-1.5 rounded-full bg-muted-foreground/40" />
        <span className="size-1.5 rounded-full bg-muted-foreground/40" />
        <span className="size-1.5 rounded-full bg-muted-foreground/40" />
      </div>
      <div className="flex h-20 items-center justify-center">
        <LockKeyholeIcon className="size-6" />
      </div>
    </div>
  );
}
