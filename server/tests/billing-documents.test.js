require("./helpers/setup");
process.env.BILLING_SELLER_NAME = "Moyo Test Ltd";
process.env.BILLING_SELLER_ADDRESS = "KG 7 Ave | Kigali | Rwanda";
process.env.BILLING_SELLER_EMAIL = "billing@example.com";
process.env.BILLING_SELLER_TAX_ID = "123456789";

const { describe, it, beforeEach, mock } = require("node:test");
const assert = require("node:assert/strict");

// A 1×1 PNG instead of the real logo, so no test reaches the network.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);
const fetchMock = mock.method(globalThis, "fetch", () =>
  Promise.resolve(
    new Response(PNG, {
      status: 200,
      headers: { "content-type": "image/png" },
    }),
  ),
);

const f = require("../src/modules/billing/billing.format");
const config = require("../src/modules/billing/billing.config");
const documents = require("../src/modules/billing/billing.documents");
const { renderPdf } = require("../src/documents/pdf");
const assets = require("../src/documents/assets");
const { renderEmail } = require("../src/emails");

// Intl puts a no-break space between a currency code and the amount.
const plain = (s) => s.replaceAll(String.fromCharCode(0xa0), " ");
const pageCount = (pdf) =>
  Number(/\/Type \/Pages\s*\/Count (\d+)/.exec(pdf.toString("latin1"))?.[1]);

const company = {
  id: "c1",
  name: "Hotel <Kivu>",
  address: "Avenue du Lac 12",
  city: "Goma",
  country: "CD",
  timezone: "Africa/Lubumbashi",
  contactPhone: "+243970000000",
  contactEmail: "desk@example.com",
};
const invoice = {
  id: "i1",
  kind: "PERIOD",
  billingCycle: "MONTHLY",
  number: "ABCDEFGH-0001",
  amountMinor: 5_700_000n,
  amountUsdCents: 2000,
  currency: "CDF",
  exchangeRate: "2850.000000",
  periodStart: new Date("2026-12-02T08:00:00Z"),
  periodEnd: new Date("2027-01-02T08:00:00Z"),
  createdAt: new Date("2026-12-02T08:00:00Z"),
  paidAt: new Date("2026-12-02T08:01:00Z"),
  plan: { name: "Business" },
};
const payment = {
  id: "p1",
  receiptNumber: "2272-1113-7327",
  provider: "ORANGE_COD",
  phoneNumber: "243970001234",
  completedAt: new Date("2026-12-02T08:01:00Z"),
};

describe("billing format", () => {
  it("formats money in the currency's own decimals", () => {
    assert.equal(f.money(2000, "USD"), "$20.00");
    assert.equal(f.moneyWithCode(2000, "USD"), "$20.00 USD");
    assert.equal(plain(f.money(5_700_000n, "CDF")), "CDF 57,000.00");
    assert.equal(plain(f.moneyWithCode(5_700_000n, "CDF")), "CDF 57,000.00");
    assert.equal(plain(f.money(25_000, "RWF")), "RWF 25,000");
  });

  it("formats dates in the company's time zone", () => {
    const lateUtc = new Date("2026-12-02T23:30:00Z");
    assert.equal(f.longDate(lateUtc, "UTC"), "December 2, 2026");
    assert.equal(f.longDate(lateUtc, "Africa/Kigali"), "December 3, 2026");
    assert.equal(
      f.period(invoice.periodStart, invoice.periodEnd, "UTC"),
      "Dec 2, 2026–Jan 2, 2027",
    );
  });

  it("names providers and hides all but the last digits", () => {
    assert.equal(f.providerName("MTN_MOMO_RWA"), "MTN MoMo");
    assert.equal(f.providerName("VODACOM_MPESA_COD"), "M-Pesa");
    assert.equal(f.providerName("SOMETHING_NEW_ZMB"), "Something New");
    assert.equal(
      f.paymentMethod("AIRTEL_COD", "+243 970 00 1234"),
      "Airtel Money - 1234",
    );
    assert.equal(f.paymentMethod(null, null), "Mobile money");
  });

  it("makes invoice and receipt numbers", () => {
    assert.match(f.invoicePrefix(), /^[A-HJKMNP-TV-Z]{8}$/);
    assert.equal(f.invoiceNumber("ABCDEFGH", 7), "ABCDEFGH-0007");
    assert.match(f.receiptNumber(), /^\d{4}-\d{4}-\d{4}$/);
  });

  it("builds the seller from the environment", () => {
    assert.deepEqual(config.seller(), {
      name: "Moyo Test Ltd",
      lines: [
        "KG 7 Ave",
        "Kigali",
        "Rwanda",
        "billing@example.com",
        "Tax ID 123456789",
      ],
    });
  });
});

describe("billing documents", () => {
  const [invoiceDoc, receiptDoc] = documents.subscriptionDocuments({
    seller: config.seller(),
    company,
    invoice,
    payment,
  });

  it("builds the invoice and the receipt of a paid plan", () => {
    assert.equal(invoiceDoc.filename, "Invoice-ABCDEFGH-0001.pdf");
    assert.equal(receiptDoc.filename, "Receipt-2272-1113-7327.pdf");
    assert.equal(
      plain(invoiceDoc.headline),
      "CDF 57,000.00 due December 2, 2026",
    );
    assert.equal(
      plain(receiptDoc.headline),
      "CDF 57,000.00 paid on December 2, 2026",
    );
    assert.deepEqual(invoiceDoc.billTo.lines, [
      "Avenue du Lac 12",
      "Goma",
      "Congo - Kinshasa",
      "+243970000000",
      "desk@example.com",
    ]);
    assert.equal(receiptDoc.items[0].detail, "Dec 2, 2026–Jan 2, 2027");
    assert.match(receiptDoc.notes[0], /\$20\.00 at 1 USD = 2,850 CDF/);
    assert.deepEqual(receiptDoc.history.rows[0].slice(0, 2), [
      "Orange Money - 1234",
      "December 2, 2026",
    ]);
  });

  it("builds a sale receipt and a refund receipt from the company", () => {
    const deposit = {
      ...payment,
      amountMinor: 1_000_000n,
      currency: "CDF",
      customerName: "Amani",
      customerEmail: "amani@example.com",
      customerMessage: "Room 4",
    };
    const sale = documents.saleReceipt({ company, payment: deposit });
    assert.equal(sale.logo, false);
    assert.equal(sale.seller.name, "Hotel <Kivu>");
    assert.deepEqual(sale.billTo, {
      name: "Amani",
      lines: ["amani@example.com"],
    });
    assert.equal(sale.items[0].description, "Room 4");

    const refund = documents.refundReceipt({
      company,
      refund: {
        ...payment,
        receiptNumber: "1111-2222-3333",
        amountMinor: 400_000n,
        currency: "CDF",
      },
      deposit,
    });
    assert.equal(refund.filename, "Refund-1111-2222-3333.pdf");
    assert.equal(
      plain(refund.headline),
      "CDF 4,000.00 refunded on December 2, 2026",
    );
    assert.deepEqual(refund.meta[1], {
      label: "Original receipt",
      value: "2272-1113-7327",
    });
  });
});

describe("billing PDFs", () => {
  beforeEach(() => {
    assets.resetLogo();
    fetchMock.mock.resetCalls();
  });

  const [invoiceDoc] = documents.subscriptionDocuments({
    seller: config.seller(),
    company,
    invoice,
    payment,
  });

  it("renders a one-page PDF with the logo", async () => {
    const pdf = await renderPdf(invoiceDoc);
    assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
    assert.equal(pageCount(pdf), 1);
    assert.equal(fetchMock.mock.callCount(), 1);

    await renderPdf(invoiceDoc);
    assert.equal(fetchMock.mock.callCount(), 1, "the logo is kept in memory");
  });

  it("goes on without the logo when it can't be loaded", async () => {
    fetchMock.mock.mockImplementationOnce(() =>
      Promise.resolve(new Response("nope", { status: 404 })),
    );
    const pdf = await renderPdf(invoiceDoc);
    assert.equal(pageCount(pdf), 1);
  });

  it("adds pages for long documents", async () => {
    const items = Array.from({ length: 40 }, (_, i) => ({
      description: `Item ${i + 1}`,
      detail: "Second line",
      quantity: "1",
      unitPrice: "$1.00",
      amount: "$1.00",
    }));
    const pdf = await renderPdf({ ...invoiceDoc, items });
    assert.equal(pageCount(pdf), 3);
  });

  it("refuses a document that doesn't match the model", async () => {
    await assert.rejects(() => renderPdf({ ...invoiceDoc, items: [] }));
  });
});

describe("billing-document email", () => {
  const docs = documents.subscriptionDocuments({
    seller: config.seller(),
    company,
    invoice,
    payment,
  });

  it("summarises the receipt and attaches both PDFs", async () => {
    const mail = await renderEmail({
      template: "billing-document",
      variables: {
        name: "Amani",
        subject: "Your Moyo receipt [#2272-1113-7327]",
        intro: ["Thank you for paying for Hotel <Kivu>."],
        documents: docs,
      },
    });
    assert.equal(mail.subject, "Your Moyo receipt [#2272-1113-7327]");
    assert.deepEqual(
      mail.attachments.map((a) => [a.filename, a.contentType]),
      [
        ["Invoice-ABCDEFGH-0001.pdf", "application/pdf"],
        ["Receipt-2272-1113-7327.pdf", "application/pdf"],
      ],
    );
    assert.ok(mail.attachments.every((a) => Buffer.isBuffer(a.content)));
    assert.ok(mail.html.includes("Hotel &lt;Kivu&gt;"));
    assert.ok(!mail.html.includes("<Kivu>"));
    assert.ok(
      plain(mail.html).includes("CDF 57,000.00 paid on December 2, 2026"),
    );
    assert.ok(
      mail.text.includes(
        "Attached: Invoice-ABCDEFGH-0001.pdf, Receipt-2272-1113-7327.pdf",
      ),
    );
  });

  it("refuses an invalid payload without retrying", async () => {
    await assert.rejects(
      () =>
        renderEmail({
          template: "billing-document",
          variables: { name: "Amani", subject: "x", intro: [], documents: [] },
        }),
      { name: "UnrecoverableError" },
    );
  });
});

describe("stored billing documents (R2)", () => {
  const storage = require("../src/lib/storage");
  const store = require("../src/documents/store");
  const COMPANY = "11111111-1111-4111-8111-111111111111";
  const INVOICE = "22222222-2222-4222-8222-222222222222";
  const key = store.keys.subscription(COMPANY, INVOICE, "invoice");
  const [doc] = documents.subscriptionDocuments({
    seller: config.seller(),
    company,
    invoice,
    payment,
  });
  const objects = new Map();
  const configured = mock.method(storage, "isConfigured", () => true);
  const getObject = mock.method(storage, "getObject", (k) =>
    Promise.resolve(objects.get(k) ?? null),
  );
  const putObject = mock.method(storage, "putObject", ({ key: k, body }) => {
    if (objects.has(k)) return Promise.resolve({ key: k, created: false });
    objects.set(k, body);
    return Promise.resolve({ key: k, created: true });
  });

  beforeEach(() => {
    objects.clear();
    configured.mock.mockImplementation(() => true);
    getObject.mock.resetCalls();
    putObject.mock.resetCalls();
  });

  it("names the keys under the company", () => {
    assert.equal(
      key,
      `companies/${COMPANY}/billing/subscriptions/${INVOICE}/invoice.pdf`,
    );
    assert.match(store.keys.receipt(COMPANY, INVOICE), store.KEY);
    assert.doesNotMatch(`companies/${COMPANY}/logo.png`, store.KEY);
  });

  it("stores the first copy and serves it afterwards", async () => {
    const first = await store.storedPdf(doc, key);
    assert.equal(putObject.mock.callCount(), 1);
    assert.equal(putObject.mock.calls[0].arguments[0].ifAbsent, true);
    assert.equal(
      putObject.mock.calls[0].arguments[0].contentType,
      "application/pdf",
    );

    const again = await store.storedPdf(doc, key);
    assert.equal(putObject.mock.callCount(), 1);
    assert.ok(again.equals(first));
  });

  it("serves the copy another process stored first", async () => {
    const theirs = Buffer.from("%PDF-1.7 theirs");
    getObject.mock.mockImplementationOnce(() => Promise.resolve(null));
    objects.set(key, theirs);
    const pdf = await store.storedPdf(doc, key);
    assert.ok(pdf.equals(theirs));
  });

  it("still renders when R2 is down or not set up", async () => {
    getObject.mock.mockImplementationOnce(() =>
      Promise.reject(new Error("R2 down")),
    );
    const pdf = await store.storedPdf(doc, key);
    assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");

    configured.mock.mockImplementation(() => false);
    await store.storedPdf(doc, key);
    assert.equal(putObject.mock.callCount(), 0);
  });

  it("refuses a key outside billing documents", async () => {
    await assert.rejects(store.storedPdf(doc, `companies/${COMPANY}/x.pdf`));
  });

  it("attaches the stored copies to the email", async () => {
    const stored = Buffer.from("%PDF-1.7 stored invoice");
    objects.set(key, stored);
    const mail = await renderEmail({
      template: "billing-document",
      variables: {
        name: "Amani",
        subject: "Your Moyo receipt",
        intro: ["Thanks."],
        documents: [doc],
        storageKeys: [key],
      },
    });
    assert.ok(mail.attachments[0].content.equals(stored));

    await assert.rejects(
      renderEmail({
        template: "billing-document",
        variables: {
          name: "Amani",
          subject: "Your Moyo receipt",
          intro: ["Thanks."],
          documents: [doc],
          storageKeys: ["../../etc/passwd"],
        },
      }),
      { name: "UnrecoverableError" },
    );
  });
});
