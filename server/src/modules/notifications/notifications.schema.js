const { z } = require("zod");
const {
  idParams,
  pagination,
  booleanQuery,
} = require("../../utils/validators");
const { VISIBLE_CATEGORIES, CHANNELS } = require("./notification.types");

exports.list = z.object({
  query: z.object({
    ...pagination,
    unread: booleanQuery.optional(),
    category: z.enum(VISIBLE_CATEGORIES).optional(),
  }),
});

exports.idParams = idParams;

exports.stream = z.object({
  headers: z.object({
    "last-event-id": z
      .string()
      .regex(/^\d{1,18}$/, "Invalid event id")
      .optional(),
  }),
});

exports.setPreferences = z.object({
  body: z
    .object({
      preferences: z
        .array(
          z
            .object({
              category: z.enum(VISIBLE_CATEGORIES),
              channel: z.enum(CHANNELS),
              enabled: z.boolean(),
            })
            .strict(),
        )
        .min(1)
        .max(20),
    })
    .strict(),
});
