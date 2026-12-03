const { UnrecoverableError } = require("bullmq");
const { z } = require("zod");
const { escapeHtml, renderLayout } = require("../layout");

const variablesSchema = z.object({
  name: z.string().trim().min(1).max(120),
  deviceName: z.string().trim().min(1).max(100),
  platform: z.string().trim().min(1).max(30),
  ipAddress: z.string().max(64).nullable(),
  location: z.string().max(200).nullable(),
  time: z.string().min(1).max(100),
});

function renderNewDeviceEmail(payload) {
  const parsed = variablesSchema.safeParse(payload.variables);
  if (!parsed.success) {
    throw new UnrecoverableError("Invalid new-device email payload");
  }
  const v = parsed.data;

  const rows = [
    ["Device", `${v.deviceName} (${v.platform})`],
    ["IP address", v.ipAddress ?? "Unknown"],
    ["Location", v.location ?? "Unknown"],
    ["Time", v.time],
  ];

  const table = rows
    .map(
      ([label, value]) =>
        `<tr><td style="padding:4px 16px 4px 0;color:#888888;">${escapeHtml(label)}</td>` +
        `<td style="padding:4px 0;color:#111111;">${escapeHtml(value)}</td></tr>`,
    )
    .join("");

  return {
    subject: "New sign-in to your MarketFlow account",
    text: [
      `Hello ${v.name},`,
      "",
      "Your MarketFlow account was just signed in on a new device:",
      "",
      ...rows.map(([label, value]) => `${label}: ${value}`),
      "",
      "If this was you, you can ignore this email.",
      "If not, change your password and sign out the session from your account settings.",
    ].join("\n"),
    html: renderLayout({
      title: "New sign-in",
      bodyHtml: `
        <p style="margin:0 0 16px;">Hello ${escapeHtml(v.name)},</p>
        <p style="margin:0 0 20px;">Your MarketFlow account was just signed in on a new device:</p>
        <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 22px;font-size:14px;">${table}</table>
        <p style="margin:0 0 8px;">If this was you, you can ignore this email.</p>
        <p style="margin:0;">If not, change your password and sign out the session from your account settings.</p>`,
    }),
  };
}

module.exports = renderNewDeviceEmail;
