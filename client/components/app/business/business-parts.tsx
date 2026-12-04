"use client";

import type { ReactNode } from "react";
import type { Company, CompanyPermission } from "@/lib/api";
import { BUSINESS_TYPES } from "@/lib/business";

export const ROLE_LABELS: Record<string, string> = { OWNER: "Owner" };

export const roleLabel = (role: string) => ROLE_LABELS[role] ?? role;

export const typeLabel = (value: string) =>
  BUSINESS_TYPES.find((t) => t.value === value)?.label ?? value;

export const can = (company: Company, permission: CompanyPermission) =>
  company.permissions.includes(permission);

export const businessHref = (id: string, tab?: string) =>
  `/app/business/view/?id=${encodeURIComponent(id)}${tab ? `&tab=${tab}` : ""}`;

/** Bordered group of rows, like the account settings pages. */
export function Section({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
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
      <div className="divide-y border bg-card">{children}</div>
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

export function NotSet() {
  return <span className="text-muted-foreground">Not added</span>;
}
