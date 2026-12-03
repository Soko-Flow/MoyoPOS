const { UnrecoverableError } = require("bullmq");
const { z } = require("zod");
const { escapeHtml, renderLayout, LINKS } = require("../layout");

const purposeCopy = {
  REGISTER: {
    heading: "Register",
    subject: "Register your MarketFlow account",
    message: "Use this code to complete your MarketFlow registration.",
  },
  LOGIN: {
    heading: "Login",
    subject: "Your MarketFlow login code",
    message: "Use this code to complete your MarketFlow login.",
  },
  EMAIL_MFA: {
    heading: "Verify",
    subject: "Verify your MarketFlow sign-in",
    message: "Use this code to verify your identity.",
  },
  RESET_PASSWORD: {
    heading: "Reset Password",
    subject: "Reset your MarketFlow password",
    message: "Use this code to reset your MarketFlow password.",
  },
  REAUTH: {
    heading: "Confirm it's you",
    subject: "Confirm it's you on MarketFlow",
    message:
      "Use this code to confirm it's you before changing your security settings.",
  },
};

const variablesSchema = z.object({
  name: z.string().trim().min(1).max(120),
  code: z.string().regex(/^\d{6}$/),
  expiresInMinutes: z.number().int().positive(),
});

function renderAuthCodeEmail(payload) {
  const copy = purposeCopy[payload.purpose];
  const parsed = variablesSchema.safeParse(payload.variables);

  if (!copy || !parsed.success) {
    throw new UnrecoverableError("Invalid auth-code email payload");
  }

  const { name, code, expiresInMinutes } = parsed.data;

  return {
    subject: copy.subject,
    text: [
      `Hello ${name},`,
      "",
      copy.message,
      "",
      code,
      "",
      `This code expires in ${expiresInMinutes} minutes.`,
      "If you didn't request this, you can ignore this email.",
      "",
      ...LINKS.map(({ label, href }) => `${label}: ${href}`),
    ].join("\n"),
    html: renderLayout({
      title: copy.heading,
      bodyHtml: `
        <p style="margin:0 0 16px;">Hello ${escapeHtml(name)},</p>
        <p style="margin:0 0 20px;">${escapeHtml(copy.message)}</p>
        <div style="margin:0 0 18px;color:#111111;font-size:30px;font-weight:600;letter-spacing:8px;line-height:1.3;">
          ${escapeHtml(code)}
        </div>
        <p style="margin:0 0 22px;">This code expires in ${expiresInMinutes} minutes.</p>
        <p style="margin:0;">If you didn't request this, you can ignore this email.</p>`,
    }),
  };
}

module.exports = renderAuthCodeEmail;
