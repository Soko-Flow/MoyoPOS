const { UnrecoverableError } = require("bullmq");
const { z } = require("zod");
const { escapeHtml, renderLayout, LINKS } = require("../layout");

const copy = {
  "app-enabled": {
    subject: "Two-factor sign-in is on",
    title: "Authenticator app added",
    message:
      "An authenticator app was set up for two-factor sign-in on your MarketFlow account.",
  },
  "app-disabled": {
    subject: "Authenticator app removed",
    title: "Authenticator app removed",
    message:
      "The authenticator app was removed from two-factor sign-in on your MarketFlow account.",
  },
  "email-enabled": {
    subject: "Email two-factor sign-in is on",
    title: "Email codes turned on",
    message:
      "Email codes were turned on for two-factor sign-in on your MarketFlow account.",
  },
  "email-disabled": {
    subject: "Email two-factor sign-in is off",
    title: "Email codes turned off",
    message:
      "Email codes were turned off for two-factor sign-in on your MarketFlow account.",
  },
  "codes-regenerated": {
    subject: "New backup codes were created",
    title: "New backup codes",
    message:
      "New backup codes were created for your MarketFlow account. The old codes no longer work.",
  },
  "code-used": {
    subject: "A backup code was used to sign in",
    title: "Backup code used",
    message: "A backup code was used to sign in to your MarketFlow account.",
  },
  "reset-by-admin": {
    subject: "Two-factor sign-in was turned off",
    title: "Two-factor sign-in reset",
    message:
      "A MarketFlow administrator turned off two-factor sign-in on your account and removed your backup codes. Turn it on again from your security settings.",
  },
};

const variablesSchema = z.object({
  name: z.string().trim().min(1).max(120),
  action: z.enum(Object.keys(copy)),
  remaining: z.number().int().min(0).nullable(),
  ipAddress: z.string().max(64).nullable(),
  location: z.string().max(200).nullable(),
  time: z.string().min(1).max(100),
});

const support = LINKS.find((link) => link.label === "Contact support");

function renderMfaChangedEmail(payload) {
  const parsed = variablesSchema.safeParse(payload.variables);
  if (!parsed.success) {
    throw new UnrecoverableError("Invalid mfa-changed email payload");
  }
  const v = parsed.data;
  const text = copy[v.action];

  const extra =
    v.action === "code-used" && v.remaining !== null
      ? `You have ${v.remaining} backup code${v.remaining === 1 ? "" : "s"} left.` +
        (v.remaining <= 2 ? " Create new ones in your security settings." : "")
      : null;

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
    subject: text.subject,
    text: [
      `Hello ${v.name},`,
      "",
      text.message,
      ...(extra ? [extra] : []),
      "",
      ...rows.map(([label, value]) => `${label}: ${value}`),
      "",
      "If this wasn't you, reset your password now and contact support:",
      support.href,
      "",
      ...LINKS.map(({ label, href }) => `${label}: ${href}`),
    ].join("\n"),
    html: renderLayout({
      title: text.title,
      bodyHtml: `
        <p style="margin:0 0 16px;">Hello ${escapeHtml(v.name)},</p>
        <p style="margin:0 0 ${extra ? 8 : 20}px;">${escapeHtml(text.message)}</p>
        ${extra ? `<p style="margin:0 0 20px;">${escapeHtml(extra)}</p>` : ""}
        <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 22px;font-size:14px;">${table}</table>
        <p style="margin:0;">If this wasn't you, reset your password now and
          <a href="${escapeHtml(support.href)}" target="_blank" rel="noopener" style="color:#111111;text-decoration:underline;">contact support</a>.</p>`,
    }),
  };
}

module.exports = renderMfaChangedEmail;
