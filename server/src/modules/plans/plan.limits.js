const { z } = require("zod");

const count = (description, fallback = 0) =>
  Object.freeze({ type: "count", description, default: fallback });
const feature = (description) =>
  Object.freeze({ type: "feature", description, default: false });

const LIMITS = Object.freeze({
  establishments: count("Locations (physical sites)", 1),
  members: count(
    "Active members and pending invitations, the owner included",
    1,
  ),
  posDevices: count("Shared POS machines set up for the business", 1),
  products: count("Catalogue items"),
  customers: count("Customer profiles"),

  orders: feature("Orders and kitchen or bar preparation"),
  expenses: feature("Expense tracking"),
  secondaryCurrencies: feature("Prices in more than one currency"),
  reportExports: feature("Export reports to Excel or PDF"),
  suppliersPurchases: feature("Suppliers and purchase orders"),
  loyalty: feature("Customer loyalty"),
  hotelReservations: feature("Rooms, reservations and stay billing"),
  stockTransfers: feature("Stock transfers between locations"),
  customPermissions: feature("Change what each role may do"),
  mobileMoneyIntegration: feature("Collect mobile money in the app"),
});

const MAX_COUNT = 1_000_000;

const valueSchema = {
  count: z.number().int().min(0).max(MAX_COUNT).nullable(),
  feature: z.boolean(),
};

const limitsSchema = z
  .object(
    Object.fromEntries(
      Object.entries(LIMITS).map(([key, limit]) => [
        key,
        valueSchema[limit.type].optional(),
      ]),
    ),
  )
  .strict();

function resolveLimits(stored) {
  const values = stored && typeof stored === "object" ? stored : {};
  return Object.fromEntries(
    Object.entries(LIMITS).map(([key, limit]) => [
      key,
      Object.hasOwn(values, key) ? values[key] : limit.default,
    ]),
  );
}

const catalogue = () =>
  Object.entries(LIMITS).map(([key, limit]) => ({ key, ...limit }));

module.exports = { LIMITS, limitsSchema, resolveLimits, catalogue };
