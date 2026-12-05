const { PDFDocument } = require("pdfkit");
const { documentSchema } = require("./model");
const { loadFonts, loadLogo } = require("./assets");

// A4 in points. The layout follows the invoice and receipt samples: title and
// logo, the numbers, seller and customer side by side, the headline amount,
// the items, the totals, then the payment history and a footer on every page.
const MARGIN = 40;
const FOOTER_SPACE = 70;
const COLORS = Object.freeze({
  text: "#111111",
  muted: "#555555",
  rule: "#dddddd",
  link: "#4f46e5",
});
const FONT = Object.freeze({
  regular: "Geist",
  medium: "Geist-Medium",
  semibold: "Geist-SemiBold",
});

function collect(doc) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
}

/** Renders a billing document (see `model.js`) to a PDF buffer. */
async function renderPdf(input) {
  const model = documentSchema.parse(input);
  const logo = model.logo ? await loadLogo() : null;
  const fonts = loadFonts();

  const doc = new PDFDocument({
    size: "A4",
    margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
    bufferPages: true,
    font: null,
    info: {
      Title: `${model.title} ${model.meta[0].value}`,
      Author: model.seller.name,
      Creator: "Moyo",
      Producer: "Moyo",
    },
  });
  const done = collect(doc);
  doc.registerFont(FONT.regular, fonts.regular);
  doc.registerFont(FONT.medium, fonts.medium);
  doc.registerFont(FONT.semibold, fonts.semibold);

  const pageWidth = doc.page.width;
  const pageHeight = doc.page.height;
  const left = MARGIN;
  const right = pageWidth - MARGIN;
  const width = right - left;
  let y = MARGIN;

  const style = (font = FONT.regular, size = 9, color = COLORS.text) =>
    doc.font(font).fontSize(size).fillColor(color);
  const write = (str, x, top, { font, size, color, ...options } = {}) => {
    style(font, size, color);
    doc.text(str, x, top, { lineBreak: false, ...options });
  };
  const writeRight = (str, rightEdge, top, boxWidth, opts = {}) =>
    write(str, rightEdge - boxWidth, top, {
      ...opts,
      width: boxWidth,
      align: "right",
    });
  const rule = (top, from = left, to = right, color = COLORS.rule, w = 0.5) =>
    doc
      .moveTo(from, top)
      .lineTo(to, top)
      .lineWidth(w)
      .strokeColor(color)
      .stroke();
  const ensureSpace = (needed) => {
    if (y + needed <= pageHeight - FOOTER_SPACE) return;
    doc.addPage();
    y = MARGIN;
  };

  // Title and logo.
  write(model.title, left, y, { font: FONT.semibold, size: 22 });
  if (logo)
    doc.image(logo, right - 72, y - 2, {
      fit: [72, 28],
      align: "right",
      valign: "top",
    });
  y += 44;

  // Numbers and dates.
  style(FONT.semibold, 9);
  const labelWidth =
    Math.max(...model.meta.map((m) => doc.widthOfString(m.label))) + 10;
  model.meta.forEach((m, i) => {
    write(m.label, left, y, { font: FONT.semibold });
    write(m.value, left + labelWidth, y, {
      font: i === 0 ? FONT.semibold : FONT.regular,
      width: width - labelWidth,
      ellipsis: true,
    });
    y += 14;
  });
  y += 20;

  // Seller and customer.
  const columnWidth = width * 0.4 - 12;
  const party = (p, x) => {
    let top = y;
    write(p.name, x, top, {
      font: FONT.semibold,
      width: columnWidth,
      ellipsis: true,
    });
    top += 16;
    for (const l of p.lines) {
      write(l, x, top, { width: columnWidth, ellipsis: true });
      top += 14;
    }
    return top;
  };
  const sellerEnd = party(model.seller, left);
  const buyerEnd = model.billTo ? party(model.billTo, left + width * 0.4) : y;
  y = Math.max(sellerEnd, buyerEnd) + 22;

  // Headline amount.
  write(model.headline, left, y, {
    font: FONT.semibold,
    size: 15,
    width,
    ellipsis: true,
  });
  y += 24;
  if (model.link) {
    write(model.link.label, left, y, {
      font: FONT.medium,
      color: COLORS.link,
      link: model.link.url,
      underline: true,
    });
    y += 18;
  }
  y += 14;

  // Items.
  const amountWidth = 80;
  const qtyRight = right - amountWidth * 2;
  const unitRight = right - amountWidth;
  const descriptionWidth = qtyRight - 50 - left;
  const header = (columns) => {
    write(columns[0], left, y, { size: 7.5 });
    columns
      .slice(1)
      .forEach(([label, edge, w]) =>
        writeRight(label, edge, y, w, { size: 7.5 }),
      );
    y += 12;
    rule(y, left, right, COLORS.text, 1);
    y += 8;
  };
  ensureSpace(60);
  header([
    "Description",
    ["Qty", qtyRight, 40],
    ["Unit price", unitRight, amountWidth - 8],
    ["Amount", right, amountWidth - 8],
  ]);
  for (const item of model.items) {
    style();
    const descriptionHeight = doc.heightOfString(item.description, {
      width: descriptionWidth,
    });
    const detailHeight = item.detail
      ? doc.heightOfString(item.detail, { width: descriptionWidth })
      : 0;
    ensureSpace(descriptionHeight + detailHeight + 12);
    write(item.description, left, y, {
      width: descriptionWidth,
      lineBreak: true,
    });
    if (item.detail)
      write(item.detail, left, y + descriptionHeight + 2, {
        width: descriptionWidth,
        lineBreak: true,
      });
    writeRight(item.quantity, qtyRight, y, 40);
    writeRight(item.unitPrice, unitRight, y, amountWidth - 8);
    writeRight(item.amount, right, y, amountWidth - 8);
    y += descriptionHeight + (detailHeight ? detailHeight + 2 : 0) + 14;
  }

  // Totals.
  const totalsLeft = left + width * 0.5;
  ensureSpace(model.totals.length * 18 + 10);
  for (const total of model.totals) {
    rule(y, totalsLeft);
    y += 4;
    const font = total.strong ? FONT.semibold : FONT.regular;
    write(total.label, totalsLeft, y, { font });
    writeRight(total.value, right, y, right - totalsLeft - 100, { font });
    y += 16;
  }

  // Notes.
  if (model.notes.length) {
    y += 8;
    for (const note of model.notes) {
      style(FONT.regular, 8, COLORS.muted);
      const h = doc.heightOfString(note, { width });
      ensureSpace(h + 4);
      write(note, left, y, {
        size: 8,
        color: COLORS.muted,
        width,
        lineBreak: true,
      });
      y += h + 4;
    }
  }

  // Payment history.
  if (model.history) {
    const { title, columns, rows } = model.history;
    y += 22;
    ensureSpace(70);
    write(title, left, y, { font: FONT.semibold, size: 15 });
    y += 34;
    const dateLeft = left + width * 0.49;
    const paidRight = left + width * 0.8;
    const historyRow = (cells, size) => {
      write(cells[0], left, y, {
        size,
        width: dateLeft - left - 10,
        ellipsis: true,
      });
      write(cells[1], dateLeft, y, { size });
      writeRight(cells[2], paidRight, y, 100, { size });
      writeRight(cells[3], right, y, right - paidRight - 10, { size });
    };
    historyRow(columns, 7.5);
    y += 12;
    rule(y, left, right, COLORS.text, 1);
    y += 8;
    for (const row of rows) {
      ensureSpace(20);
      historyRow(row, 9);
      y += 18;
    }
  }

  // Footer on every page. Without the bottom margin PDFKit would start a new
  // page for text written this low.
  const { start, count } = doc.bufferedPageRange();
  for (let i = start; i < start + count; i++) {
    doc.switchToPage(i);
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    rule(pageHeight - 52);
    write(model.footer, left, pageHeight - 40, {
      size: 7.5,
      width: width - 80,
      ellipsis: true,
    });
    writeRight(
      `Page ${i - start + 1} of ${count}`,
      right,
      pageHeight - 40,
      80,
      {
        size: 7.5,
      },
    );
    doc.page.margins.bottom = bottom;
  }

  doc.end();
  return await done;
}

module.exports = { renderPdf };
