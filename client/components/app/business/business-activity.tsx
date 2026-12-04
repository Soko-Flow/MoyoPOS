"use client";

import { useEffect, useState } from "react";
import { format, formatDistanceToNow } from "date-fns";
import { ChevronLeftIcon, ChevronRightIcon, RefreshCwIcon } from "lucide-react";
import { typeLabel } from "@/components/app/business/business-parts";
import { messageFor } from "@/components/auth/shared";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { companiesApi } from "@/lib/api";
import type { AuditLogItem, Company, PageMeta } from "@/lib/api";
import { timezoneLabel } from "@/lib/business";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 20;

const FIELD_LABELS: Record<string, string> = {
  name: "Name",
  businessType: "Type",
  type: "Type",
  city: "City",
  address: "Address",
  timezone: "Time zone",
  contactEmail: "Email",
  contactPhone: "Phone",
  phone: "Phone",
  isActive: "Status",
};

function formatValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "empty";
  if (field === "businessType" || field === "type")
    return typeLabel(String(value));
  if (field === "timezone") return timezoneLabel(String(value));
  if (field === "isActive") return value ? "Active" : "Inactive";
  return String(value);
}

function describe(item: AuditLogItem, locations: Map<string, string>): string {
  const created = item.changes?.name?.to;
  const location =
    (item.targetId && locations.get(item.targetId)) ??
    (typeof created === "string" ? created : null);
  const isActive = item.changes?.isActive;

  switch (item.action) {
    case "company.created":
      return "Created the business";
    case "company.updated":
      return "Updated the business details";
    case "establishment.created":
      return location ? `Added the location ${location}` : "Added a location";
    case "establishment.updated":
      if (isActive && Object.keys(item.changes ?? {}).length === 1) {
        const verb = isActive.to ? "Reopened" : "Closed";
        return location
          ? `${verb} the location ${location}`
          : `${verb} a location`;
      }
      return location
        ? `Updated the location ${location}`
        : "Updated a location";
    default:
      return item.action.replaceAll(".", " ").replaceAll("_", " ");
  }
}

export function BusinessActivity({ company }: { company: Company }) {
  const [page, setPage] = useState(1);
  const [nonce, setNonce] = useState(0);
  const [data, setData] = useState<{
    key: string;
    items: AuditLogItem[];
    meta?: PageMeta;
  } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(
    null,
  );
  const [locations, setLocations] = useState<Map<string, string>>(new Map());

  const key = `${company.id}:${page}:${nonce}`;

  useEffect(() => {
    let active = true;
    companiesApi.auditLogs(company.id, page, PAGE_SIZE).then(
      (result) => {
        if (active) setData({ key, ...result });
      },
      (err) => {
        if (active) setError({ key, message: messageFor(err) });
      },
    );
    return () => {
      active = false;
    };
  }, [key, company.id, page]);

  // Location names, so entries show the current name of the location.
  useEffect(() => {
    let active = true;
    companiesApi.establishments(company.id).then(
      (items) => {
        if (active) setLocations(new Map(items.map((e) => [e.id, e.name])));
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [company.id, nonce]);

  const loading = data?.key !== key && error?.key !== key;
  const failed = !loading && error?.key === key ? error.message : null;
  const items = data?.items ?? [];
  const meta = data?.meta;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-sm font-medium">Activity</h2>
        <Button
          variant="ghost"
          size="sm"
          disabled={loading}
          onClick={() => setNonce((n) => n + 1)}
        >
          <RefreshCwIcon className={cn(loading && "animate-spin")} />
          Refresh
        </Button>
      </div>
      <p className="-mt-1 text-xs text-muted-foreground">
        Who changed what in {company.name}, newest first.
      </p>

      <div className="divide-y border bg-card">
        {loading && !data ? (
          <div className="flex flex-col gap-3 px-4 py-3.5">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        ) : failed && !data ? (
          <p className="px-4 py-3.5 text-xs text-destructive">{failed}</p>
        ) : items.length === 0 ? (
          <p className="px-4 py-3.5 text-xs text-muted-foreground">
            No activity yet.
          </p>
        ) : (
          items.map((item) => {
            const changes =
              item.action.endsWith(".created") || !item.changes
                ? []
                : Object.entries(item.changes);
            return (
              <div
                key={item.id}
                className={cn(
                  "flex items-start justify-between gap-6 px-4 py-3 transition-opacity",
                  loading && "opacity-60",
                )}
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-emerald-500" />
                  <div className="min-w-0">
                    <p className="text-sm">{describe(item, locations)}</p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {item.actor?.name ?? "Deleted user"}
                    </p>
                    {changes.length ? (
                      <ul className="mt-1.5 flex flex-col gap-0.5 text-xs text-muted-foreground">
                        {changes.map(([field, change]) => (
                          <li key={field} className="truncate">
                            <span className="text-foreground">
                              {FIELD_LABELS[field] ?? field}
                            </span>
                            : {formatValue(field, change.from)} →{" "}
                            {formatValue(field, change.to)}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </div>
                <time
                  dateTime={item.occurredAt}
                  title={format(new Date(item.occurredAt), "PPpp")}
                  className="shrink-0 text-xs text-muted-foreground"
                >
                  {formatDistanceToNow(new Date(item.occurredAt), {
                    addSuffix: true,
                  })}
                </time>
              </div>
            );
          })
        )}
      </div>

      {failed && data ? (
        <p className="text-xs text-destructive">{failed}</p>
      ) : null}

      {meta && meta.totalPages > 1 ? (
        <div className="flex items-center justify-between gap-4">
          <span className="text-xs text-muted-foreground">
            Page {meta.page} of {meta.totalPages} · {meta.total} entries
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={loading || !meta.hasPrev}
              onClick={() => setPage(Math.max(1, meta.page - 1))}
            >
              <ChevronLeftIcon />
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={loading || !meta.hasNext}
              onClick={() => setPage(meta.page + 1)}
            >
              Next
              <ChevronRightIcon />
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
