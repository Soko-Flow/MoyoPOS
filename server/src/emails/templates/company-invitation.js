const { UnrecoverableError } = require("bullmq");
const { z } = require("zod");
const { escapeHtml, renderLayout, LINKS } = require("../layout");

const variablesSchema = z.object({
  company: z.string().trim().min(1).max(120),
  inviter: z.string().trim().min(1).max(120),
  role: z.string().trim().min(1).max(60),
  url: z
    .string()
    .url()
    .max(500)
    .refine((u) => /^https?:\/\//.test(u), "Use an http(s) link"),
  expires: z.string().min(1).max(100),
});

function renderCompanyInvitationEmail(payload) {
  const parsed = variablesSchema.safeParse(payload.variables);
  if (!parsed.success) {
    throw new UnrecoverableError("Invalid company-invitation email payload");
  }
  const v = parsed.data;
  const intro = `${v.inviter} invited you to join ${v.company} on Moyo as ${v.role}.`;
  const next =
    "Open the invitation to accept it. You'll set your password and the PIN you use on the business's computers.";
  const expiry = `The invitation expires on ${v.expires}.`;
  const ignore =
    "If you weren't expecting this, ignore this email. Nothing happens unless you accept.";

  return {
    subject: `Join ${v.company} on Moyo`,
    text: [
      "Hello,",
      "",
      intro,
      next,
      "",
      `Accept the invitation: ${v.url}`,
      "",
      expiry,
      ignore,
      "",
      ...LINKS.map(({ label, href }) => `${label}: ${href}`),
    ].join("\n"),
    html: renderLayout({
      title: "You're invited",
      preheader: intro,
      bodyHtml: `
        <p style="margin:0 0 16px;">Hello,</p>
        <p style="margin:0 0 8px;">${escapeHtml(intro)}</p>
        <p style="margin:0 0 24px;">${escapeHtml(next)}</p>
        <p style="margin:0 0 24px;">
          <a href="${escapeHtml(v.url)}" target="_blank" rel="noopener"
             style="display:inline-block;background:#111111;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 20px;">
            Accept the invitation
          </a>
        </p>
        <p style="margin:0 0 8px;font-size:13px;">Or open this link: <a href="${escapeHtml(v.url)}" target="_blank" rel="noopener" style="color:#111111;word-break:break-all;">${escapeHtml(v.url)}</a></p>
        <p style="margin:0 0 8px;font-size:13px;color:#888888;">${escapeHtml(expiry)}</p>
        <p style="margin:0;font-size:13px;color:#888888;">${escapeHtml(ignore)}</p>`,
    }),
  };
}

module.exports = renderCompanyInvitationEmail;
