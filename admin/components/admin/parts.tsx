"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import {
  ArrowLeftIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  CircleCheckIcon,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TableCell, TableRow } from "@/components/ui/table";
import type { PageMeta } from "@/lib/api";
import { humanize } from "@/lib/format";
import { messageFor } from "@/lib/messages";
import { cn } from "@/lib/utils";

/** Page frame: title, description, actions, then the content. */
export function Page({
  title,
  description,
  actions,
  back,
  children,
  wide,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  back?: { href: string; label: string };
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className={cn(
        "mx-auto flex w-full flex-col gap-8 px-4 py-8 sm:px-6",
        wide ? "max-w-7xl" : "max-w-5xl",
      )}
    >
      <div className="flex flex-col gap-3">
        {back ? (
          <Link
            href={back.href}
            className="inline-flex w-fit items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeftIcon className="size-3.5" />
            {back.label}
          </Link>
        ) : null}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="truncate text-lg font-semibold tracking-tight">
              {title}
            </h1>
            {description ? (
              <p className="text-xs text-muted-foreground">{description}</p>
            ) : null}
          </div>
          {actions ? (
            <div className="flex flex-wrap items-center gap-2">{actions}</div>
          ) : null}
        </div>
      </div>
      {children}
    </div>
  );
}

/** Bordered group of rows, like the client's settings pages. */
export function Section({
  title,
  description,
  action,
  children,
  bare,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  /** No border around the content (for tables, which bring their own). */
  bare?: boolean;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-sm font-medium">{title}</h2>
        {action}
      </div>
      {description ? (
        <p className="-mt-1 text-xs text-muted-foreground">{description}</p>
      ) : null}
      {bare ? children : <div className="divide-y border bg-card">{children}</div>}
    </section>
  );
}

export function Row({
  label,
  description,
  children,
}: {
  label: ReactNode;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-6 px-4 py-3.5">
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        {description ? (
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      <div className="min-w-0 shrink-0 text-right text-xs">{children}</div>
    </div>
  );
}

/** Error or success line for a page's last action. */
export function Feedback({
  error,
  notice,
}: {
  error?: string | null;
  notice?: string | null;
}) {
  if (!error && !notice) return null;
  return (
    <Alert variant={error ? "destructive" : "default"}>
      {error ? <CircleAlertIcon /> : <CircleCheckIcon />}
      <AlertDescription>{error ?? notice}</AlertDescription>
    </Alert>
  );
}

export function LoadError({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry?: () => void;
}) {
  return (
    <Alert variant="destructive">
      <CircleAlertIcon />
      <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
        <span>{messageFor(error)}</span>
        {onRetry ? (
          <Button size="xs" variant="outline" onClick={onRetry}>
            Try again
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

type Tone = "default" | "secondary" | "destructive" | "outline";

const TONES: Record<string, Tone> = {
  ACTIVE: "default",
  COMPLETED: "default",
  SENT: "default",
  DELIVERED: "default",
  SUCCESS: "default",
  APPROVED: "default",
  SCHEDULED: "secondary",
  SENDING: "secondary",
  PROCESSING: "secondary",
  ACCEPTED: "secondary",
  ENQUEUED: "secondary",
  CREATED: "secondary",
  IN_RECONCILIATION: "secondary",
  PENDING_EMAIL: "secondary",
  QUEUED: "secondary",
  WARN: "secondary",
  DRAFT: "outline",
  ARCHIVED: "outline",
  INFO: "outline",
  SKIPPED: "outline",
  SUSPENDED: "destructive",
  FAILED: "destructive",
  REJECTED: "destructive",
  CANCELLED: "destructive",
  CRITICAL: "destructive",
  FAILURE: "destructive",
  BOUNCED: "destructive",
  COMPLAINED: "destructive",
};

export function StatusBadge({
  value,
  label,
}: {
  value: string | null | undefined;
  label?: string;
}) {
  if (!value) return <span className="text-muted-foreground">—</span>;
  return (
    <Badge variant={TONES[value] ?? "outline"}>{label ?? humanize(value)}</Badge>
  );
}

export function Pager({
  meta,
  onPage,
  loading,
}: {
  meta: PageMeta | undefined;
  onPage: (page: number) => void;
  loading?: boolean;
}) {
  if (!meta) return null;
  return (
    <div className="flex items-center justify-between gap-4 text-xs text-muted-foreground">
      <span>
        {meta.total === 0
          ? "No results"
          : `Page ${meta.page} of ${meta.totalPages} · ${meta.total} in total`}
      </span>
      <div className="flex gap-1">
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Previous page"
          disabled={!meta.hasPrev || loading}
          onClick={() => onPage(meta.page - 1)}
        >
          <ChevronLeftIcon />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Next page"
          disabled={!meta.hasNext || loading}
          onClick={() => onPage(meta.page + 1)}
        >
          <ChevronRightIcon />
        </Button>
      </div>
    </div>
  );
}

/** Placeholder rows while a table loads, or a message when it's empty. */
export function TableState({
  columns,
  loading,
  empty,
  rows = 5,
}: {
  columns: number;
  loading: boolean;
  empty: string;
  rows?: number;
}) {
  if (loading) {
    return (
      <>
        {Array.from({ length: rows }, (_, i) => (
          <TableRow key={i}>
            <TableCell colSpan={columns}>
              <Skeleton className="h-4 w-full" />
            </TableCell>
          </TableRow>
        ))}
      </>
    );
  }
  return (
    <TableRow>
      <TableCell
        colSpan={columns}
        className="py-10 text-center text-muted-foreground"
      >
        {empty}
      </TableCell>
    </TableRow>
  );
}

/** Label/value pairs in two columns. */
export function Details({
  items,
}: {
  items: { label: string; value: ReactNode }[];
}) {
  return (
    <dl className="grid gap-px border bg-border sm:grid-cols-2">
      {items.map((item) => (
        <div key={item.label} className="flex flex-col gap-1 bg-card px-4 py-3">
          <dt className="text-xs text-muted-foreground">{item.label}</dt>
          <dd className="min-w-0 text-sm break-words">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Mono({ children }: { children: ReactNode }) {
  return <span className="font-mono text-xs break-all">{children}</span>;
}

/** A row of filters above a table. */
export function Filters({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-end gap-3">{children}</div>;
}

export function FilterField({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-xs text-muted-foreground">
        {label}
      </label>
      {children}
    </div>
  );
}

export function TableFrame({ children }: { children: ReactNode }) {
  return <div className="border bg-card">{children}</div>;
}
