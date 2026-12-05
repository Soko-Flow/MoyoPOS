const { z } = require("zod");
const { country, currency } = require("../../utils/validators");

const rate = z
  .union([z.number(), z.string()])
  .transform((v) => String(v).trim())
  .pipe(
    z
      .string()
      .regex(
        /^\d{1,13}(\.\d{1,6})?$/,
        "Use a positive number with at most 6 decimals",
      ),
  )
  .refine((v) => Number(v) > 0, "Must be greater than 0");

exports.setRate = z.object({
  params: z.object({ country }),
  body: z
    .object({ currency, rate, approvalId: z.string().uuid().optional() })
    .strict(),
});
