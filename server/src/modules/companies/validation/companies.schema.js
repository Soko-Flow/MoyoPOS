const { z } = require("zod");
const {
  emptyToUndefined,
  text,
  optionalText,
  email,
  phone,
  uuid,
  currency,
  country,
  timezone,
  pagination,
  booleanQuery,
} = require("../../../utils/validators");
const { currenciesFor, timezonesFor } = require("../../../utils/countries");

const BUSINESS_TYPES = Object.freeze([
  "RESTAURANT",
  "HOTEL",
  "BAR",
  "SHOP",
  "SUPERMARKET",
  "PHARMACY",
  "SALON",
  "OTHER",
]);

exports.BUSINESS_TYPES = BUSINESS_TYPES;

const emptyToNull = (schema) =>
  z.preprocess((v) => (v === "" ? null : v), schema.nullable().optional());

const atLeastOne = (schema) =>
  schema.refine((b) => Object.values(b).some((v) => v !== undefined), {
    message: "Send at least one field to change",
  });

const companyParams = z.object({
  params: z.object({ companyId: uuid }),
});

const establishmentParams = z.object({
  params: z.object({ companyId: uuid, establishmentId: uuid }),
});

exports.companyParams = companyParams;
exports.establishmentParams = establishmentParams;

exports.create = z.object({
  body: z
    .object({
      name: text(120),
      businessType: z.enum(BUSINESS_TYPES),
      country,
      city: text(100),
      address: optionalText(255),
      currency,
      secondaryCurrencies: z.array(currency).max(3).default([]),
      timezone,
      contactEmail: emptyToUndefined(email.optional()),
      contactPhone: emptyToUndefined(phone.optional()),
      // Plan key from GET /plans. Without it the business has no plan and
      // the owner picks one next (POST /companies/:id/subscription).
      planKey: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z][a-z0-9-]{1,31}$/, "Invalid plan")
        .optional(),
    })
    .strict()
    .superRefine((body, ctx) => {
      const currencies = currenciesFor(body.country);
      if (!currencies.includes(body.currency)) {
        ctx.addIssue({
          code: "custom",
          path: ["currency"],
          message: `Use one of: ${currencies.join(", ")}`,
        });
      }

      const extra = body.secondaryCurrencies;
      if (
        extra.includes(body.currency) ||
        new Set(extra).size !== extra.length ||
        extra.some((c) => !currencies.includes(c))
      ) {
        const others = currencies.filter((c) => c !== body.currency);
        ctx.addIssue({
          code: "custom",
          path: ["secondaryCurrencies"],
          message: others.length
            ? `Use other currencies from: ${others.join(", ")}`
            : "This country has no other currency to accept",
        });
      }

      const timezones = timezonesFor(body.country);
      if (!timezones.includes(body.timezone)) {
        ctx.addIssue({
          code: "custom",
          path: ["timezone"],
          message: `Use one of: ${timezones.join(", ")}`,
        });
      }
    }),
});

exports.update = companyParams.extend({
  body: atLeastOne(
    z
      .object({
        name: text(120).optional(),
        businessType: z.enum(BUSINESS_TYPES).optional(),
        city: text(100).optional(),
        address: emptyToNull(text(255)),
        timezone: timezone.optional(),
        contactEmail: emptyToNull(email),
        contactPhone: emptyToNull(phone),
      })
      .strict(),
  ),
});

exports.auditLogs = companyParams.extend({
  query: z.object(pagination),
});

exports.listEstablishments = companyParams.extend({
  query: z.object({ active: booleanQuery.optional() }),
});

exports.createEstablishment = companyParams.extend({
  body: z
    .object({
      name: text(120),
      type: z.enum(BUSINESS_TYPES),
      city: optionalText(100),
      address: optionalText(255),
      phone: emptyToUndefined(phone.optional()),
    })
    .strict(),
});

exports.updateEstablishment = establishmentParams.extend({
  body: atLeastOne(
    z
      .object({
        name: text(120).optional(),
        type: z.enum(BUSINESS_TYPES).optional(),
        city: emptyToNull(text(100)),
        address: emptyToNull(text(255)),
        phone: emptyToNull(phone),
        isActive: z.boolean().optional(),
      })
      .strict(),
  ),
});
