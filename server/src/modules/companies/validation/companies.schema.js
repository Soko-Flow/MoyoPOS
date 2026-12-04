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
      timezone,
      contactEmail: emptyToUndefined(email.optional()),
      contactPhone: emptyToUndefined(phone.optional()),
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
