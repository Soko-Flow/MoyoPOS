const { z } = require("zod");
const {
  uuid,
  email,
  emptyToUndefined,
  phone,
  currency,
  positiveAmountMinor,
  optionalText,
  pagination,
  dateRange,
  refineDateRange,
  idempotencyKey,
} = require("../../../utils/validators");
const states = require("../config/payments.status");

const companyParams = z.object({ companyId: uuid });
const paymentParams = companyParams.extend({ paymentId: uuid });
const provider = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_]{2,50}$/, "Invalid provider");

const pawapayCountry = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, "Use a 3-letter country code, e.g. COD");

module.exports = {
  account: z.object({ params: companyParams }),

  wallets: z.object({
    params: companyParams,
    query: z.object({ country: pawapayCountry.optional() }),
  }),

  availability: z.object({
    params: companyParams,
    query: z.object({
      country: pawapayCountry.optional(),
      operationType: z.enum(["DEPOSIT", "PAYOUT", "REFUND"]).optional(),
    }),
  }),

  connectAccount: z.object({
    params: companyParams,
    body: z
      .object({
        environment: z.enum(["SANDBOX", "PRODUCTION"]),
        apiToken: z
          .string()
          .trim()
          .min(20)
          .max(4096)
          .regex(/^\S+$/, "Invalid API token"),
      })
      .strict(),
  }),

  updateAccount: z.object({
    params: companyParams,
    body: z.object({ signRequests: z.boolean() }).strict(),
  }),

  listPayments: z.object({
    params: companyParams,
    query: refineDateRange(
      z.object({
        ...pagination,
        ...dateRange,
        status: z.enum(states.ALL).optional(),
        kind: z.enum(states.KINDS).optional(),
      }),
    ),
  }),

  paymentParams: z.object({ params: paymentParams }),

  deposit: z.object({
    params: companyParams,
    headers: z.object({ "idempotency-key": idempotencyKey }),
    body: z
      .object({
        amount: positiveAmountMinor,
        currency,
        phoneNumber: phone,
        provider: provider.optional(),
        customerMessage: optionalText(22),
        // The customer's receipt (and refund receipt) goes to this address.
        customerName: optionalText(120),
        customerEmail: emptyToUndefined(email.optional()),
      })
      .strict(),
  }),

  refund: z.object({
    params: paymentParams,
    body: z
      .object({
        amount: positiveAmountMinor.optional(),
        reason: optionalText(200),
      })
      .strict(),
  }),

  callback: z.object({
    params: z.object({
      scope: z.union([z.literal("platform"), uuid]),
      kind: z.enum(["deposits", "payouts", "refunds", "checkouts"]),
    }),
  }),
};
