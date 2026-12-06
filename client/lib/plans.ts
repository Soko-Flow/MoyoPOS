import type {
  BillingCycle,
  Plan,
  PlanCountKey,
  PlanFeatureKey,
} from "@/lib/api";

export const COUNTS: Record<
  PlanCountKey,
  { label: string; one: string; many: string }
> = {
  establishments: { label: "Locations", one: "location", many: "locations" },
  members: { label: "Team members", one: "team member", many: "team members" },
  posDevices: {
    label: "POS machines",
    one: "POS machine",
    many: "POS machines",
  },
  products: { label: "Products", one: "product", many: "products" },
  customers: { label: "Customers", one: "customer", many: "customers" },
};

export const FEATURES: Record<PlanFeatureKey, string> = {
  orders: "Orders and kitchen or bar tickets",
  expenses: "Expense tracking",
  secondaryCurrencies: "Prices in more than one currency",
  reportExports: "Report exports to Excel or PDF",
  suppliersPurchases: "Suppliers and purchase orders",
  loyalty: "Customer loyalty",
  hotelReservations: "Rooms, reservations and stay billing",
  stockTransfers: "Stock transfers between locations",
  customPermissions: "Custom role permissions",
  mobileMoneyIntegration: "Mobile money collection",
};

export const COUNT_KEYS = Object.keys(COUNTS) as PlanCountKey[];
export const FEATURE_KEYS = Object.keys(FEATURES) as PlanFeatureKey[];

export const isFreePlan = (plan: Plan) =>
  !plan.monthlyPrice?.amount && !plan.yearlyPrice?.amount;

export const monthlyAmount = (plan: Plan) => plan.monthlyPrice?.amount ?? 0;

export const formatMoney = (value: number, currency: string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency }).format(value);

export function priceLabel(plan: Plan, cycle: BillingCycle): string {
  if (isFreePlan(plan)) return "Free";
  const price = cycle === "YEARLY" ? plan.yearlyPrice : plan.monthlyPrice;
  if (!price) return cycle === "YEARLY" ? "Monthly only" : "Yearly only";
  return `${formatMoney(price.amount, price.currency)} / ${cycle === "YEARLY" ? "year" : "month"}`;
}

export function limitLabel(key: PlanCountKey, limit: number | null): string {
  if (limit === null) return `Unlimited ${COUNTS[key].many}`;
  return `Up to ${limit} ${limit === 1 ? COUNTS[key].one : COUNTS[key].many}`;
}

export const formatDate = (value?: string | null) =>
  value
    ? new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(
        new Date(value),
      )
    : "—";

export const daysLabel = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

/**
 * True when the business has no plan, or its trial or grace period is over.
 * `undefined` (still loading) is false, so nothing flashes.
 */
export const needsPayment = (
  billing: { access: "FULL" | "READ_ONLY" } | null | undefined,
) => billing === null || billing?.access === "READ_ONLY";
