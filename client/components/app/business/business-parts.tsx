"use client";

import type { ReactNode } from "react";
import type { Company, CompanyPermission, CompanyRole } from "@/lib/api";
import { BUSINESS_TYPES } from "@/lib/business";

export const ROLE_LABELS: Record<CompanyRole, string> = {
  OWNER: "Owner",
  MANAGER: "Manager",
  SUPERVISOR: "Supervisor",
  CASHIER: "Cashier",
  ATTENDANT: "Attendant",
  STOCKIST: "Stock keeper",
  ACCOUNTANT: "Accountant",
  RECEPTIONIST: "Receptionist",
  KITCHEN_STAFF: "Kitchen / Bar staff",
  AUDITOR: "Auditor",
};

export const ROLE_DESCRIPTIONS: Record<CompanyRole, string> = {
  OWNER: "Everything, including business settings, locations and owners.",
  MANAGER: "Team, products, stock, sales, reports and the activity log.",
  SUPERVISOR: "Watches the tills: voids, refunds, opening and closing tills.",
  CASHIER: "Opens their till, takes payments and prints receipts.",
  ATTENDANT: "Takes orders and sends them to the kitchen or bar.",
  STOCKIST: "Products, stock, deliveries and transfers.",
  ACCOUNTANT: "Reads sales, payments and reports. Changes nothing.",
  RECEPTIONIST: "Stays and rooms, and charges added to a stay.",
  KITCHEN_STAFF: "Sees the orders to prepare and updates them.",
  AUDITOR: "Reads everything, including the activity log. Changes nothing.",
};

/** In the order the invite dialog lists them. */
export const ROLE_ORDER: CompanyRole[] = [
  "OWNER",
  "MANAGER",
  "SUPERVISOR",
  "CASHIER",
  "ATTENDANT",
  "RECEPTIONIST",
  "KITCHEN_STAFF",
  "STOCKIST",
  "ACCOUNTANT",
  "AUDITOR",
];

const ROLE_RANK: Record<CompanyRole, number> = {
  OWNER: 100,
  MANAGER: 80,
  SUPERVISOR: 60,
  CASHIER: 40,
  ATTENDANT: 40,
  STOCKIST: 40,
  ACCOUNTANT: 40,
  RECEPTIONIST: 40,
  KITCHEN_STAFF: 40,
  AUDITOR: 40,
};

/** Same rule as the server: only roles below your own; owners manage everyone. */
export function canManageRole(actor: string, target: string): boolean {
  if (!Object.hasOwn(ROLE_RANK, actor) || !Object.hasOwn(ROLE_RANK, target))
    return false;
  if (actor === "OWNER") return true;
  return ROLE_RANK[target as CompanyRole] < ROLE_RANK[actor as CompanyRole];
}

export const roleLabel = (role: string) =>
  ROLE_LABELS[role as CompanyRole] ?? role;

export const typeLabel = (value: string) =>
  BUSINESS_TYPES.find((t) => t.value === value)?.label ?? value;

export const can = (company: Company, permission: CompanyPermission) =>
  company.permissions.includes(permission);

export const businessHref = (id: string, tab?: string) =>
  `/app/business/view/?id=${encodeURIComponent(id)}${tab ? `&tab=${tab}` : ""}`;

/** The Billing page, opened on one business (or the default one). */
export const billingHref = (id?: string) =>
  `/app/billing/${id ? `?id=${encodeURIComponent(id)}` : ""}`;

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
