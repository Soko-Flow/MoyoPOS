const { UnrecoverableError } = require("bullmq");
const { z } = require("zod");
const { escapeHtml, renderLayout, LINKS } = require("../layout");
const { documentSchema } = require("../../documents/model");
const { KEY, storedPdf } = require("../../documents/store");

// Invoices and receipts: a summary of the last document in the email and
// every document attached as a PDF. `storageKeys[i]` is where documents[i] is
// kept in R2 (see src/documents/store.js), so the attachment and later
// downloads are the same file.
const variablesSchema = z.object({
  name: z.string().trim().min(1).max(120),
  subject: z.string().trim().min(1).max(150),
  intro: z.array(z.string().max(400)).min(1).max(4),
  documents: z.array(documentSchema).min(1).max(3),
  storageKeys: z.array(z.string().regex(KEY).nullable()).max(3).optional(),
});

const cell = "padding:8px 0;font-size:14px;";

function summaryHtml(doc) {
  const meta = doc.meta
    .map(
      (m) => `<tr>
        <td style="padding:2px 16px 2px 0;font-size:13px;font-weight:600;white-space:nowrap;">${escapeHtml(m.label)}</td>
        <td style="padding:2px 0;font-size:13px;">${escapeHtml(m.value)}</td>
      </tr>`,
    )
    .join("");
  const items = doc.items
    .map(
      (i) => `<tr>
        <td style="${cell}border-bottom:1px solid #eeeeee;">${escapeHtml(i.description)}${
          i.detail
            ? `<br><span style="color:#666666;font-size:13px;">${escapeHtml(i.detail)}</span>`
            : ""
        }</td>
        <td align="right" style="${cell}border-bottom:1px solid #eeeeee;white-space:nowrap;vertical-align:top;">${escapeHtml(i.amount)}</td>
      </tr>`,
    )
    .join("");
  const totals = doc.totals
    .map(
      (t) => `<tr>
        <td style="${cell}${t.strong ? "font-weight:600;" : ""}">${escapeHtml(t.label)}</td>
        <td align="right" style="${cell}white-space:nowrap;${t.strong ? "font-weight:600;" : ""}">${escapeHtml(t.value)}</td>
      </tr>`,
    )
    .join("");

  return `
    <p style="margin:24px 0 12px;font-size:20px;font-weight:600;">${escapeHtml(doc.headline)}</p>
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 16px;">${meta}</table>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-top:1px solid #111111;">
      ${items}
      ${totals}
    </table>`;
}

function summaryText(doc) {
  return [
    doc.headline,
    "",
    ...doc.meta.map((m) => `${m.label}: ${m.value}`),
    "",
    ...doc.items.map(
      (i) => `${i.description}${i.detail ? ` (${i.detail})` : ""}: ${i.amount}`,
    ),
    ...doc.totals.map((t) => `${t.label}: ${t.value}`),
  ];
}

async function renderBillingDocumentEmail(payload) {
  const parsed = variablesSchema.safeParse(payload.variables);
  if (!parsed.success) {
    throw new UnrecoverableError("Invalid billing-document email payload");
  }
  const v = parsed.data;
  const summary = v.documents.at(-1);
  const files = v.documents.map((d) => d.filename);

  const attachments = await Promise.all(
    v.documents.map(async (doc, i) => ({
      filename: doc.filename,
      content: await storedPdf(doc, v.storageKeys?.[i] ?? null),
      contentType: "application/pdf",
    })),
  );

  return {
    subject: v.subject,
    text: [
      `Hello ${v.name},`,
      "",
      ...v.intro,
      "",
      ...summaryText(summary),
      "",
      `Attached: ${files.join(", ")}`,
      "",
      ...LINKS.map(({ label, href }) => `${label}: ${href}`),
    ].join("\n"),
    html: renderLayout({
      title: summary.title,
      preheader: summary.headline,
      bodyHtml: `
        <p style="margin:0 0 16px;">Hello ${escapeHtml(v.name)},</p>
        ${v.intro
          .map((l) => `<p style="margin:0 0 12px;">${escapeHtml(l)}</p>`)
          .join("")}
        ${summaryHtml(summary)}
        <p style="margin:20px 0 0;color:#666666;font-size:13px;">Attached: ${files
          .map(escapeHtml)
          .join(", ")}</p>`,
    }),
    attachments,
  };
}

module.exports = renderBillingDocumentEmail;
