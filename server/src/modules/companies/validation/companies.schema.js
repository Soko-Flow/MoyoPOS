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

exports.companyParams = z.object({
  params: z.object({ companyId: uuid }),
});
