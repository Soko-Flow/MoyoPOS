const { z } = require("zod");
const { idParams, text, uuid } = require("../../utils/validators");
const { limitsSchema } = require("../plans/plan.limits");

const MAX_PRICE = 100_000;

const key = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z][a-z0-9-]{1,31}$/,
    "Use 2 to 32 lowercase letters, digits or dashes, starting with a letter",
  );

const dollars = z
  .number()
  .min(0)
  .max(MAX_PRICE)
  .refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6,
    "Use at most 2 decimals",
  )
  .transform((value) => Math.round(value * 100));

const fields = {
  name: text(60),
  description: text(300).nullable(),
  monthlyPrice: dollars,
  yearlyPrice: dollars.nullable(),
  trialDays: z.number().int().min(0).max(90),
  limits: limitsSchema,
  isPublic: z.boolean(),
  highlighted: z.boolean(),
  sortOrder: z.number().int().min(0).max(1000),
};

exports.planParams = idParams;

exports.listPlans = z.object({
  query: z.object({ status: z.enum(["ACTIVE", "ARCHIVED"]).optional() }),
});

exports.createPlan = z.object({
  body: z
    .object({
      key,
      name: fields.name,
      description: fields.description.optional(),
      monthlyPrice: fields.monthlyPrice,
      yearlyPrice: fields.yearlyPrice.optional(),
      trialDays: fields.trialDays.default(0),
      limits: fields.limits.default({}),
      isPublic: fields.isPublic.default(true),
      highlighted: fields.highlighted.default(false),
      sortOrder: fields.sortOrder.default(0),
    })
    .strict(),
});

exports.updatePlan = idParams.extend({
  body: z
    .object({
      ...Object.fromEntries(
        Object.entries(fields).map(([name, schema]) => [
          name,
          schema.optional(),
        ]),
      ),
      approvalId: uuid.optional(),
    })
    .strict()
    .refine(
      (body) => Object.keys(body).some((field) => field !== "approvalId"),
      "Nothing to update",
    ),
});
