const { UnrecoverableError } = require("bullmq");
const { z } = require("zod");
const { escapeHtml, renderLayout, LINKS } = require("../layout");

const variablesSchema = z.object({
  name: z.string().trim().min(1).max(120),
  action: z.enum(["reset", "changed"]),
  ipAddress: z.string().max(64).nullable(),
  location: z.string().max(200).nullable(),
  time: z.string().min(1).max(100),
});

const copy = {
  reset: {
    message: "Your MarketFlow password was reset with an email code.",
    signedOut: "All devices were signed out.",
  },
  changed: {
    message: "Your MarketFlow password was changed from a signed-in device.",
    signedOut: "Your other devices were signed out.",
  },
};

const support = LINKS.find((link) => link.label === "Contact support");

function renderPasswordChangedEmail(payload) {
  const parsed = variablesSchema.safeParse(payload.variables);
  if (!parsed.success) {
    throw new UnrecoverableError("Invalid password-changed email payload");
  }
  const v = parsed.data;
  const text = copy[v.action];

  const rows = [
    ["Time", v.time],
    ["IP address", v.ipAddress ?? "Unknown"],
    ["Location", v.location ?? "Unknown"],
  ];

  const table = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:4px 16px 4px 0;color:#888888;">${escapeHtml(label)}</td>` +
        `<td style="padding:4px 0;color:#111111;">${escapeHtml(value)}</td></tr>`,
    )
    .join("");

  return {
    subject: "Your MarketFlow password was changed",
    text: [
      `Hello ${v.name},`,
      "",
      text.message,
      text.signedOut,
      "",
      ...rows.map(([label, value]) => `${label}: ${value}`),
      "",
      "If this wasn't you, reset your password now and contact support:",
      support.href,
      "",
      ...LINKS.map(({ label, href }) => `${label}: ${href}`),
    ].join("\n"),
    html: renderLayout({
      title: "Password changed",
      bodyHtml: `
        <p style="margin:0 0 16px;">Hello ${escapeHtml(v.name)},</p>
        <p style="margin:0 0 8px;">${escapeHtml(text.message)}</p>
        <p style="margin:0 0 20px;">${escapeHtml(text.signedOut)}</p>
        <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 22px;font-size:14px;">${table}</table>
        <p style="margin:0;">If this wasn't you, reset your password now and
          <a href="${escapeHtml(support.href)}" target="_blank" rel="noopener" style="color:#111111;text-decoration:underline;">contact support</a>.</p>`,
    }),
  };
}

module.exports = renderPasswordChangedEmail;
