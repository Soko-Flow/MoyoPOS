const SITE_URL = "https://moyopos.com";

const LOGO_URL =
  "https://res.cloudinary.com/ca3kkuvm/image/upload/v1796486683/black-icon.png";

const LINKS = [
  { label: "Terms of Service", href: `${SITE_URL}/legal/terms` },
  { label: "Privacy Policy", href: `${SITE_URL}/legal/privacy` },
  { label: "Contact support", href: `${SITE_URL}/legal/support` },
];

function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}

function renderFooterLinks() {
  return LINKS.map(
    ({ label, href }) =>
      `<a href="${escapeHtml(href)}" target="_blank" rel="noopener" ` +
      `style="color:#666666;text-decoration:underline;">${escapeHtml(label)}</a>`,
  ).join('<span style="color:#cccccc;padding:0 8px;">·</span>');
}

function renderLayout({ title, bodyHtml, preheader, footerHtml }) {
  const year = new Date().getFullYear();
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(title)}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&display=swap" rel="stylesheet">
  </head>
  <body style="margin:0;padding:0;background:#ffffff;color:#1d1d1f;font-family:Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;">
    ${preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(preheader)}</div>` : ""}
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
      <tr>
        <td align="center" style="padding:24px 20px 32px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:680px;">
            <tr>
              <td style="padding:4px 0 18px;border-bottom:1px solid #d9d9d9;">
                <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td style="vertical-align:middle;padding-right:9px;">
                      <a href="${SITE_URL}" target="_blank" rel="noopener" style="text-decoration:none;">
                        <img src="${LOGO_URL}"
                             width="28" height="28" alt="Moyo"
                             style="display:block;width:28px;height:28px;border:0;">
                      </a>
                    </td>
                    <td style="vertical-align:middle;color:#111111;font-size:23px;font-weight:600;letter-spacing:-0.5px;">
                      ${escapeHtml(title)}
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 0 0;color:#666666;font-size:14px;line-height:1.55;">
                ${bodyHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:38px 5px 0;border-bottom:1px solid #d9d9d9;"></td>
            </tr>
                        ${
                          footerHtml
                            ? `<tr>
              <td style="padding:18px 8px 0;color:#666666;font-size:12px;line-height:1.6;">
                ${footerHtml}
              </td>
            </tr>`
                            : ""
                        }
            <tr>
              <td style="padding:18px 8px 0;color:#666666;font-size:12px;line-height:1.6;">
                ${renderFooterLinks()}
              </td>
            </tr>
            <tr>
              <td style="padding:8px 8px 0;color:#888888;font-size:11px;line-height:1.6;">
                © ${year} Moyo. All rights reserved.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

module.exports = { escapeHtml, renderLayout, SITE_URL, LOGO_URL, LINKS };
