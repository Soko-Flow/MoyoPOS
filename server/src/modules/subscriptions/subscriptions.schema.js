const { z } = require("zod");
const {
  uuid,
  phone,
  pagination,
  idempotencyKey,
} = require("../../utils/validators");

const companyParams = z.object({ companyId: uuid });
const planKey = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z][a-z0-9-]{1,31}$/, "Invalid plan");
const billingCycle = z.enum(["MONTHLY", "YEARLY"]);
const provider = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_]{2,50}$/, "Invalid provider");
const headers = z.object({ "idempotency-key": idempotencyKey });

module.exports = {
  params: z.object({ params: companyParams }),

  quote: z.object({
    params: companyParams,
    query: z
      .object({
        kind: z.enum(["PERIOD", "UPGRADE"]).default("PERIOD"),
        planKey: planKey.optional(),
        billingCycle: billingCycle.default("MONTHLY"),
      })
      .refine((q) => q.kind !== "UPGRADE" || q.planKey, {
        message: "Choose the plan to upgrade to",
        path: ["planKey"],
      }),
  }),

  checkout: z.object({
    params: companyParams,
    headers,
    body: z
      .object({
        planKey: planKey.optional(),
        billingCycle,
        phoneNumber: phone,
        provider: provider.optional(),
      })
      .strict(),
  }),

  upgrade: z.object({
    params: companyParams,
    headers,
    body: z
      .object({ planKey, phoneNumber: phone, provider: provider.optional() })
      .strict(),
  }),

  predictProvider: z.object({
    params: companyParams,
    body: z.object({ phoneNumber: phone }).strict(),
  }),

  start: z.object({
    params: companyParams,
    body: z.object({ planKey }).strict(),
  }),

  changePlan: z.object({
    params: companyParams,
    body: z.object({ planKey }).strict(),
  }),

  listInvoices: z.object({
    params: companyParams,
    query: z.object({ ...pagination }),
  }),

  invoice: z.object({ params: companyParams.extend({ invoiceId: uuid }) }),
};
