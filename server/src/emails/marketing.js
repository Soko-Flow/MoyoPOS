const markdownIt = require("markdown-it");
const { escapeHtml, renderLayout, LINKS } = require("./layout");
const marketingConfig = require("../modules/marketing/marketing.config");

const MarkdownIt = markdownIt.default ?? markdownIt;

const md = new MarkdownIt({ html: false, linkify: true, typographer: true });

const STYLES = {
  paragraph_open: "margin:0 0 16px;",
  heading_open:
    "margin:24px 0 12px;color:#111111;font-weight:600;line-height:1.3;",
  bullet_list_open: "margin:0 0 16px;padding-left:22px;",
  ordered_list_open: "margin:0 0 16px;padding-left:22px;",
  blockquote_open:
    "margin:0 0 16px;padding-left:14px;border-left:3px solid #d9d9d9;",
  link_open: "color:#111111;text-decoration:underline;",
};

for (const [rule, style] of Object.entries(STYLES)) {
  md.renderer.rules[rule] = (tokens, idx, options, _env, self) => {
    tokens[idx].attrSet("style", style);
    if (rule === "link_open") {
      tokens[idx].attrSet("target", "_blank");
      tokens[idx].attrSet("rel", "noopener");
    }
    return self.renderToken(tokens, idx, options);
  };
}

const defaultImage = md.renderer.rules.image;
md.renderer.rules.image = (tokens, idx, options, env, self) => {
  tokens[idx].attrSet(
    "style",
    "display:block;max-width:100%;height:auto;border:0;",
  );
  return defaultImage(tokens, idx, options, env, self);
};

const REASON =
  "You're receiving this because you subscribed to MarketFlow news and offers.";

function renderMarketingEmail({
  subject,
  preheader,
  bodyMarkdown,
  unsubscribeUrl,
}) {
  const address = marketingConfig.postalAddress();
  const footerHtml =
    `${escapeHtml(REASON)} ` +
    `<a href="${escapeHtml(unsubscribeUrl)}" target="_blank" rel="noopener" ` +
    `style="color:#666666;text-decoration:underline;">Unsubscribe</a>` +
    `<br>${escapeHtml(address)}`;

  return {
    subject,
    html: renderLayout({
      title: subject,
      preheader: preheader ?? undefined,
      bodyHtml: md.render(bodyMarkdown),
      footerHtml,
    }),
    text: [
      bodyMarkdown.trim(),
      "",
      "—",
      REASON,
      `Unsubscribe: ${unsubscribeUrl}`,
      address,
      "",
      ...LINKS.map(({ label, href }) => `${label}: ${href}`),
    ].join("\n"),
  };
}

module.exports = { renderMarketingEmail };
