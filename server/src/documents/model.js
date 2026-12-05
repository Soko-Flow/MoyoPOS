const { z } = require("zod");

// A billing document is plain, already formatted text. The billing module
// builds it from the database; the PDF and the email only lay it out.
const line = z.string().max(200);
const label = z.string().min(1).max(60);

const party = z.object({
  name: z.string().min(1).max(120),
  lines: z.array(line).max(8).default([]),
});

const documentSchema = z.object({
  kind: z.enum(["invoice", "receipt", "refund"]),
  title: z.string().min(1).max(40),
  filename: z.string().regex(/^[A-Za-z0-9._-]{1,80}\.pdf$/),
  logo: z.boolean().default(true),
  meta: z
    .array(z.object({ label, value: line }))
    .min(1)
    .max(8),
  seller: party,
  billTo: party.nullable().default(null),
  headline: line,
  link: z
    .object({ label, url: z.string().url().max(500) })
    .nullable()
    .default(null),
  items: z
    .array(
      z.object({
        description: line,
        detail: line.optional(),
        quantity: z.string().max(20),
        unitPrice: z.string().max(60),
        amount: z.string().max(60),
      }),
    )
    .min(1)
    .max(50),
  totals: z
    .array(
      z.object({
        label,
        value: z.string().max(60),
        strong: z.boolean().default(false),
      }),
    )
    .min(1)
    .max(8),
  notes: z.array(z.string().max(300)).max(5).default([]),
  history: z
    .object({
      title: label,
      columns: z.array(label).length(4),
      rows: z.array(z.array(line).length(4)).min(1).max(20),
    })
    .nullable()
    .default(null),
  footer: line,
});

module.exports = { documentSchema };
