const { UnrecoverableError } = require("bullmq");
const { z } = require("zod");

const purposeCopy = {
  REGISTER: {
    heading: "Register",
    subject: "Register your SokoFlow account",
    message: "Use this code to complete your SokoFlow registration.",
  },
  LOGIN: {
    heading: "Login",
    subject: "Your SokoFlow login code",
    message: "Use this code to complete your SokoFlow login.",
  },
  EMAIL_MFA: {
    heading: "Verify",
    subject: "Verify your SokoFlow sign-in",
    message: "Use this code to verify your identity.",
  },
  RESET_PASSWORD: {
    heading: "Reset Password",
    subject: "Reset your SokoFlow password",
    message: "Use this code to reset your SokoFlow password.",
  },
};

const variablesSchema = z.object({
  name: z.string().trim().min(1).max(120),
  code: z.string().regex(/^\d{6}$/),
  expiresInMinutes: z.number().int().positive(),
});

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

function renderAuthCodeEmail(payload) {
  const copy = purposeCopy[payload.purpose];
  const parsed = variablesSchema.safeParse(payload.variables);

  if (!copy || !parsed.success) {
    throw new UnrecoverableError("Invalid auth-code email payload");
  }

  const { name, code, expiresInMinutes } = parsed.data;
  const year = new Date().getFullYear();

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
    ].join("\n"),
    html: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(copy.heading)}</title>
  </head>
  <body style="margin:0;padding:0;background:#ffffff;color:#1d1d1f;font-family:Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
      <tr>
        <td align="center" style="padding:24px 20px 32px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:680px;">
            <tr>
              <td style="padding:4px 0 18px;border-bottom:1px solid #d9d9d9;">
                <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td style="vertical-align:middle;padding-right:9px;">
                      <img src="https://res.cloudinary.com/jfrxjwer/image/upload/v1796039452/black-icon.png"
                           width="28" height="28" alt="SokoFlow"
                           style="display:block;width:28px;height:28px;border:0;">
                    </td>
                    <td style="vertical-align:middle;color:#111111;font-size:23px;font-weight:600;letter-spacing:-0.5px;">
                      ${escapeHtml(copy.heading)}
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 0 0;color:#666666;font-size:14px;line-height:1.55;">
                <p style="margin:0 0 16px;">Hello ${escapeHtml(name)},</p>
                <p style="margin:0 0 20px;">${escapeHtml(copy.message)}</p>
                <div style="margin:0 0 18px;color:#111111;font-size:30px;font-weight:600;letter-spacing:8px;line-height:1.3;">
                  ${code}
                </div>
                <p style="margin:0 0 22px;">This code expires in ${expiresInMinutes} minutes.</p>
                <p style="margin:0;">If you didn't request this, you can ignore this email.</p>
              </td>
            </tr>
            <tr>
              <td style="padding:38px 5px 0;border-bottom:1px solid #d9d9d9;"></td>
            </tr>
            <tr>
              <td style="padding:18px 8px 0;color:#888888;font-size:11px;line-height:1.6;">
                © ${year} SokoFlow. All rights reserved.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`,
  };
}

module.exports = renderAuthCodeEmail;
