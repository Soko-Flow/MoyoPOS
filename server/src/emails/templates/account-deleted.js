const { UnrecoverableError } = require("bullmq");
const { z } = require("zod");
const { escapeHtml, renderLayout, LINKS } = require("../layout");

const variablesSchema = z.object({
  name: z.string().trim().min(1).max(120),
  by: z.enum(["self", "admin", "company"]),
  time: z.string().min(1).max(100),
  company: z.string().trim().min(1).max(120).optional(),
});

const copy = {
  self: () => "Your Moyo account was deleted at your request.",
  admin: () => "Your Moyo account was deleted by a Moyo administrator.",
  company: (v) =>
    `${v.company ?? "The business you worked for"} removed you from its team. Your Moyo account was only used there, so it was deleted.`,
};

const support = LINKS.find((link) => link.label === "Contact support");

function renderAccountDeletedEmail(payload) {
  const parsed = variablesSchema.safeParse(payload.variables);
  if (!parsed.success) {
    throw new UnrecoverableError("Invalid account-deleted email payload");
  }
  const v = parsed.data;
  const message = copy[v.by](v);
  const detail =
    "Your profile, sign-in methods and devices were removed. This can't be undone.";

  return {
    subject: "Your Moyo account was deleted",
    text: [
      `Hello ${v.name},`,
      "",
      message,
      detail,
      "",
      `Time: ${v.time}`,
      "",
      "If you didn't expect this, contact support:",
      support.href,
      "",
      ...LINKS.map(({ label, href }) => `${label}: ${href}`),
    ].join("\n"),
    html: renderLayout({
      title: "Account deleted",
      bodyHtml: `
        <p style="margin:0 0 16px;">Hello ${escapeHtml(v.name)},</p>
        <p style="margin:0 0 8px;">${escapeHtml(message)}</p>
        <p style="margin:0 0 20px;">${escapeHtml(detail)}</p>
        <p style="margin:0 0 22px;font-size:14px;color:#888888;">Time: <span style="color:#111111;">${escapeHtml(v.time)}</span></p>
        <p style="margin:0;">If you didn't expect this,
          <a href="${escapeHtml(support.href)}" target="_blank" rel="noopener" style="color:#111111;text-decoration:underline;">contact support</a>.</p>`,
    }),
  };
}

module.exports = renderAccountDeletedEmail;
