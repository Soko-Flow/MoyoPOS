const { z } = require("zod");
const { CURRENCIES, COUNTRIES } = require("./countries");

const emptyToUndefined = (schema) =>
  z.preprocess((v) => (v === "" ? undefined : v), schema);

const text = (max = 255) => z.string().trim().min(1).max(max);
const optionalText = (max = 255) => emptyToUndefined(text(max).optional());

const uuid = z.string().uuid("Invalid id");
const idParams = z.object({ params: z.object({ id: uuid }) });

const email = z.string().trim().toLowerCase().email().max(254);

const E164 = /^\+[1-9]\d{6,14}$/;
const phone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s().-]/g, ""))
  .pipe(z.string().regex(E164, "Invalid phone number (use +243...)"));

const password = z
  .string()
  .min(15, "Use at least 15 characters")
  .max(128, "Use no more than 128 characters");

const pin = z.string().regex(/^\d{4,6}$/, "PIN must be 4 to 6 digits");

const currency = z.string().trim().toUpperCase().pipe(z.enum(CURRENCIES));
const country = z.string().trim().toUpperCase().pipe(z.enum(COUNTRIES));
const timezone = z.string().trim().min(1).max(64);
const amountMinor = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const positiveAmountMinor = amountMinor.min(1, "Amount must be greater than 0");
const money = z.object({ amount: positiveAmountMinor, currency });

const MAX_LIMIT = 100;

const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).default(20),
};

const search = optionalText(100);

const booleanQuery = z.enum(["true", "false"]).transform((v) => v === "true");

// ?sort=-createdAt,name  ->  [{ field: "createdAt", direction: "desc" }, ...]
function sortQuery(allowed, defaultSort = "-createdAt") {
  return z
    .string()
    .default(defaultSort)
    .transform((value, ctx) => {
      const parts = value.split(",").filter(Boolean);
      if (parts.length === 0 || parts.length > 3) {
        ctx.addIssue({ code: "custom", message: "Use 1 to 3 sort fields" });
        return z.NEVER;
      }
      const result = [];
      for (const part of parts) {
        const desc = part.startsWith("-");
        const field = desc ? part.slice(1) : part;
        if (!allowed.includes(field)) {
          ctx.addIssue({
            code: "custom",
            message: `Cannot sort by "${field}"`,
          });
          return z.NEVER;
        }
        result.push({ field, direction: desc ? "desc" : "asc" });
      }
      return result;
    });
}

// ?from=2026-01-01&to=2026-01-31
const dateRange = {
  from: emptyToUndefined(z.coerce.date().optional()),
  to: emptyToUndefined(z.coerce.date().optional()),
};

const refineDateRange = (schema) =>
  schema.refine((v) => !v.from || !v.to || v.from <= v.to, {
    message: "'from' must be before or equal to 'to'",
    path: ["to"],
  });

const idempotencyKey = z
  .string()
  .trim()
  .min(8)
  .max(128)
  .regex(/^[\w-]+$/, "Invalid idempotency key");

const idempotencyHeader = z.object({
  headers: z.object({ "idempotency-key": idempotencyKey }),
});

module.exports = {
  emptyToUndefined,
  text,
  optionalText,
  uuid,
  idParams,
  email,
  phone,
  password,
  pin,
  CURRENCIES,
  currency,
  COUNTRIES,
  country,
  timezone,
  amountMinor,
  positiveAmountMinor,
  money,
  MAX_LIMIT,
  pagination,
  search,
  booleanQuery,
  sortQuery,
  dateRange,
  refineDateRange,
  idempotencyKey,
  idempotencyHeader,
};
