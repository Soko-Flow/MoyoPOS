"use client";

import Link from "next/link";
import { ChevronRightIcon, PlusIcon, StoreIcon } from "lucide-react";
import {
  businessHref,
  roleLabel,
  typeLabel,
} from "@/components/app/business/business-parts";
import { TYPE_ICONS } from "@/components/app/business/create-business-form";
import { useBusinesses } from "@/components/app/businesses";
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

export default function BusinessesPage() {
  const { businesses } = useBusinesses();

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-6 py-10">
      <div className="flex items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-semibold tracking-tight">Businesses</h1>
          <p className="text-sm text-muted-foreground">
            The businesses you own or work in.
          </p>
        </div>
        {businesses && businesses.length > 0 ? (
          <Link
            href="/app/business/new/"
            className={buttonVariants({ variant: "outline" })}
          >
            <PlusIcon />
            New business
          </Link>
        ) : null}
      </div>

      {businesses === null ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      ) : businesses.length === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <StoreIcon />
            </EmptyMedia>
            <EmptyTitle>No business yet</EmptyTitle>
            <EmptyDescription>
              Create your shop, restaurant or hotel to start selling.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link href="/app/business/new/" className={buttonVariants()}>
              <PlusIcon />
              Create business
            </Link>
          </EmptyContent>
        </Empty>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {businesses.map((business) => {
            const Icon = TYPE_ICONS[business.businessType] ?? StoreIcon;
            return (
              <li key={business.id}>
                <Link
                  href={businessHref(business.id)}
                  className="group flex items-center gap-3 border bg-card p-4 transition-colors outline-none hover:border-ring/60 focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center border bg-muted/40">
                    <Icon className="size-5" />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-sm font-medium">
                      {business.name}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {typeLabel(business.businessType)} ·{" "}
                      {roleLabel(business.role)}
                    </span>
                  </div>
                  {business.status === "SUSPENDED" ? (
                    <Badge variant="destructive">Suspended</Badge>
                  ) : null}
                  <ChevronRightIcon className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
