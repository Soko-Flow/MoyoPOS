const { z } = require("zod");
const {
  uuid,
  idParams,
  optionalText,
  pagination,
  search,
  sortQuery,
} = require("../../utils/validators");

const text = (max) => z.string().trim().min(1).max(max);
const name = text(120);
const subject = text(150);
const bodyMarkdown = z.string().trim().min(1).max(50_000);
const scheduledAt = z.iso
  .datetime({ offset: true })
  .transform((v) => new Date(v));
const link = z
  .string()
  .trim()
  .max(200)
  .regex(/^\/app\/[\w\-/]*$/, "Link must start with /app/");

exports.campaignParams = idParams;

exports.listCampaigns = z.object({
  query: z.object({
    ...pagination,
    search,
    status: z
      .enum(["DRAFT", "SCHEDULED", "SENDING", "SENT", "CANCELLED"])
      .optional(),
    sort: sortQuery(["createdAt", "name", "scheduledAt"]),
  }),
});

exports.createCampaign = z.object({
  body: z
    .object({
      name,
      subject,
      preheader: optionalText(200),
      bodyMarkdown,
    })
    .strict(),
});

exports.updateCampaign = idParams.extend({
  body: z
    .object({
      name: name.optional(),
      subject: subject.optional(),
      preheader: text(200).nullable().optional(),
      bodyMarkdown: bodyMarkdown.optional(),
    })
    .strict()
    .refine((v) => Object.keys(v).length > 0, "Nothing to update"),
});

exports.sendCampaign = idParams.extend({
  body: z
    .object({
      scheduledAt: scheduledAt.optional(),
      approvalId: uuid.optional(),
    })
    .strict()
    .default({}),
});

exports.listAnnouncements = z.object({ query: z.object(pagination) });

exports.createAnnouncement = z.object({
  body: z
    .object({
      title: text(120),
      body: text(500),
      link: link.optional(),
      audience: z.enum(["ALL", "SELF"]).default("ALL"),
    })
    .strict(),
});
