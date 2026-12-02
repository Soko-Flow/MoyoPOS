const { z } = require("zod");
const { MB, PURPOSES } = require("./file.rules");

const key = z
  .string()
  .regex(
    /^companies\/[0-9a-f-]{36}\/[a-z-]+\/[0-9a-f-]{36}\.[a-z0-9]{2,5}$/i,
    "Invalid file key",
  );

exports.requestUpload = z.object({
  body: z
    .object({
      purpose: z.enum(Object.keys(PURPOSES)),
      contentType: z.string().trim().toLowerCase(),
      size: z.number().int().positive(),
    })
    .strict()
    .superRefine((value, ctx) => {
      const rule = PURPOSES[value.purpose];
      if (!rule.types[value.contentType]) {
        ctx.addIssue({
          code: "custom",
          path: ["contentType"],
          message: "File type not allowed for this purpose",
        });
      }
      if (value.size > rule.maxBytes) {
        ctx.addIssue({
          code: "custom",
          path: ["size"],
          message: `File too large (max ${rule.maxBytes / MB} MB)`,
        });
      }
    }),
});

exports.confirmUpload = z.object({ body: z.object({ key }).strict() });

exports.download = z.object({
  query: z.object({ key, filename: z.string().trim().max(100).optional() }),
});
