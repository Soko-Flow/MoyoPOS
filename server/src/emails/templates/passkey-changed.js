const { UnrecoverableError } = require("bullmq");
const { z } = require("zod");
const { escapeHtml, renderLayout, LINKS } = require("../layout");

const variablesSchema = z.object({
  name: z.string().trim().min(1).max(120),
  action: z.enum(["added", "removed"]),
  passkeyName: z.string().trim().min(1).max(100),
  ipAddress: z.string().max(64).nullable(),
  location: z.string().max(200).nullable(),
  time: z.string().min(1).max(100),
});

const copy = {
  added: {
    subject: "A passkey was added to your MarketFlow account",
    title: "Passkey added",
    message:
      "A new passkey was added to your MarketFlow account. It can be used to sign in without a password.",
    warning:
      "If this wasn't you, remove the passkey in your security settings, reset your password and",
  },
  removed: {
    subject: "A passkey was removed from your MarketFlow account",
    title: "Passkey removed",
    message:
      "A passkey was removed from your MarketFlow account. It can no longer be used to sign in.",
    warning: "If this wasn't you, reset your password now and",
  },
};

const support = LINKS.find((link) => link.label === "Contact support");

function renderPasskeyChangedEmail(payload) {
  const parsed = variablesSchema.safeParse(payload.variables);
  if (!parsed.success) {
    throw new UnrecoverableError("Invalid passkey-changed email payload");
  }
  const v = parsed.data;
  const text = copy[v.action];

  const rows = [
    ["Passkey", v.passkeyName],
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
    subject: text.subject,
    text: [
      `Hello ${v.name},`,
      "",
      text.message,
      "",
      ...rows.map(([label, value]) => `${label}: ${value}`),
      "",
      `${text.warning} contact support:`,
      support.href,
      "",
      ...LINKS.map(({ label, href }) => `${label}: ${href}`),
    ].join("\n"),
    html: renderLayout({
      title: text.title,
      bodyHtml: `
        <p style="margin:0 0 16px;">Hello ${escapeHtml(v.name)},</p>
        <p style="margin:0 0 20px;">${escapeHtml(text.message)}</p>
        <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 22px;font-size:14px;">${table}</table>
        <p style="margin:0;">${escapeHtml(text.warning)}
          <a href="${escapeHtml(support.href)}" target="_blank" rel="noopener" style="color:#111111;text-decoration:underline;">contact support</a>.</p>`,
    }),
  };
}

module.exports = renderPasskeyChangedEmail;
