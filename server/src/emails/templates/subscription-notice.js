const { UnrecoverableError } = require("bullmq");
const { z } = require("zod");
const { escapeHtml, renderLayout, LINKS } = require("../layout");

const KINDS = [
  "renewal_due",
  "past_due",
  "read_only",
  "canceled",
  "payment_succeeded",
  "payment_failed",
];

const variablesSchema = z.object({
  name: z.string().trim().min(1).max(120),
  company: z.string().trim().min(1).max(120),
  plan: z.string().trim().min(1).max(60),
  kind: z.enum(KINDS),
  daysLeft: z.number().int().min(0).max(366).optional(),
  trial: z.boolean().optional(),
  date: z.string().max(40).optional(),
  amount: z.string().max(60).optional(),
});

const OPEN = "Open Moyo and go to Settings → Billing.";
const plural = (n) => `${n} day${n === 1 ? "" : "s"}`;

const copy = {
  renewal_due: (v) => ({
    subject: `${v.company}: ${v.trial ? "your trial" : "your plan"} ends in ${plural(v.daysLeft ?? 0)}`,
    lines: [
      `${v.trial ? "The free trial of the" : "The"} ${v.plan} plan for ${v.company} ends on ${v.date}.`,
      `Pay with mobile money to keep everything running. ${OPEN}`,
    ],
  }),
  past_due: (v) => ({
    subject: `${v.company}: payment overdue`,
    lines: [
      `The ${v.plan} plan for ${v.company} has ended and hasn't been paid.`,
      `You keep full access until ${v.date}. After that the business becomes read-only. ${OPEN}`,
    ],
  }),
  read_only: (v) => ({
    subject: `${v.company} is now read-only`,
    lines: [
      `${v.company} can still view its data and reports, but can't make sales or changes.`,
      `Pay for a plan to continue. ${OPEN}`,
    ],
  }),
  canceled: (v) => ({
    subject: `${v.company}: plan ended`,
    lines: [
      `The ${v.plan} plan for ${v.company} has ended and the business is read-only.`,
      `Pay for a plan to continue. ${OPEN}`,
    ],
  }),
  payment_succeeded: (v) => ({
    subject: `${v.company}: payment received`,
    lines: [
      `We received ${v.amount} for the ${v.plan} plan.`,
      ...(v.date ? [`${v.company} is paid until ${v.date}.`] : []),
    ],
  }),
  payment_failed: (v) => ({
    subject: `${v.company}: payment failed`,
    lines: [
      `The payment of ${v.amount} for the ${v.plan} plan didn't go through.`,
      `Nothing was charged. Try again: ${OPEN}`,
    ],
  }),
};

function renderSubscriptionNoticeEmail(payload) {
  const parsed = variablesSchema.safeParse(payload.variables);
  if (!parsed.success) {
    throw new UnrecoverableError("Invalid subscription-notice email payload");
  }
  const v = parsed.data;
  const { subject, lines } = copy[v.kind](v);

  return {
    subject,
    text: [
      `Hello ${v.name},`,
      "",
      ...lines,
      "",
      ...LINKS.map(({ label, href }) => `${label}: ${href}`),
    ].join("\n"),
    html: renderLayout({
      title: subject,
      bodyHtml: `
        <p style="margin:0 0 16px;">Hello ${escapeHtml(v.name)},</p>
        ${lines
          .map((line) => `<p style="margin:0 0 12px;">${escapeHtml(line)}</p>`)
          .join("")}`,
    }),
  };
}

module.exports = renderSubscriptionNoticeEmail;
