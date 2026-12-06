require("./helpers/setup");
const hasDb = Boolean(process.env.TEST_DATABASE_URL);
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "";
process.env.AUTH_ACCESS_TOKEN_SECRET = Buffer.alloc(32, 7).toString("base64");
process.env.AUTH_OTP_PEPPER = Buffer.alloc(32, 9).toString("base64");
process.env.AUTH_MFA_ENCRYPTION_KEY = Buffer.alloc(32, 5).toString("base64");
process.env.AUTH_RATE_LIMIT_MAX = "1000";
process.env.GEOIP_DB_PATH = "";
process.env.BILLING_SELLER_NAME = "Moyo Test Ltd";
process.env.BILLING_SELLER_ADDRESS = "KG 7 Ave | Kigali | Rwanda";
// Paying is behind Turnstile: "ok" passes (see the mock below).
process.env.TURNSTILE_SECRET_KEY = "test-turnstile-secret";

const { randomUUID } = require("node:crypto");
const { describe, it, before, after, mock } = require("node:test");
const assert = require("node:assert/strict");

const queues = require("../src/queues");
mock.method(queues, "enqueue", () => Promise.resolve({ id: "1" }));
// The logo for PDFs: none in tests (documents go without it).
mock.method(globalThis, "fetch", () =>
  Promise.resolve(new Response("", { status: 404 })),
);
const geocoder = require("../src/lib/geocoder");
mock.method(geocoder, "geocode", () => Promise.resolve(null));
const turnstile = require("../src/lib/turnstile");
mock.method(turnstile, "verifyTurnstile", (token) =>
  Promise.resolve(token === "ok"),
);

// Moyo's pawaPay providers (platform.service is covered by
// payment-options.test.js).
const platform = require("../src/modules/payments/services/platform.service");
const { AppError } = require("../src/errors");
const CLOSED = new AppError("Airtel Money isn't taking payments", {
  statusCode: 409,
  code: "PAYMENT_PROVIDER_CLOSED",
});
const providerChecks = [];
mock.method(platform, "depositOptions", (market) =>
  Promise.resolve({
    country: "COD",
    prefix: "243",
    currency: market.currency,
    decimals: 2,
    providers: [{ provider: "VODACOM_MPESA_COD", name: "Vodacom M-Pesa" }],
  }),
);
mock.method(platform, "checkDeposit", (input) => {
  providerChecks.push(input);
  return input.provider === "AIRTEL_COD"
    ? Promise.reject(CLOSED)
    : Promise.resolve({ provider: input.provider });
});

const { getPrisma, disconnectPrisma } = require("../src/lib/database");

// Deposits on Moyo's own pawaPay account: write the row, never call pawaPay.
const payments = require("../src/modules/payments/services/payments.service");
const deposits = [];
mock.method(payments, "requestDeposit", async (input) => {
  const row = await getPrisma().payment.create({
    data: {
      id: randomUUID(),
      kind: "DEPOSIT",
      purpose: input.purpose,
      environment: "SANDBOX",
      onPlatformAccount: true,
      companyId: input.companyId,
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      idempotencyKey: input.idempotencyKey,
      amountMinor: BigInt(input.amount),
      currency: input.currency,
      phoneNumber: input.phoneNumber,
      status: "ACCEPTED",
      initiatedById: input.initiatedById,
    },
  });
  deposits.push({ ...input, id: row.id });
  return { id: row.id, status: row.status };
});

const request = require("supertest");
const app = require("../app");
const subscriptions = require("../src/modules/subscriptions/services/subscriptions.service");
const { hashPassword } = require("../src/modules/auth/utils/password");

const PASSWORD = "Integration-Pass-01";
const DAY_MS = 24 * 60 * 60 * 1000;
const run = randomUUID().slice(0, 8);
const email = `billing-${run}@test.moyopos.com`;
const plans = { basic: `basic-${run}`, pro: `pro-${run}` };
const phoneNumber = "+243970000000";
const state = {};

const as = (method, path) =>
  request(app)
    [method](`/api/v1${path}`)
    .set("Authorization", `Bearer ${state.token}`)
    .set("X-Turnstile-Token", "ok");
const sub = (path = "") => `/companies/${state.companyId}/subscription${path}`;
const binary = (res, done) => {
  const chunks = [];
  res.on("data", (chunk) => chunks.push(chunk));
  res.on("end", () => done(null, Buffer.concat(chunks)));
};
const emailsQueued = (template) =>
  queues.enqueue.mock.calls
    .map((c) => c.arguments)
    .filter(
      ([queue, , data]) => queue === "email" && data.template === template,
    );

async function finish(paymentId, status = "COMPLETED") {
  await getPrisma().payment.update({
    where: { id: paymentId },
    data: { status, completedAt: new Date() },
  });
  await payments.settle(paymentId);
}

describe("subscriptions without a session", () => {
  it("needs a signed-in user", async () => {
    const res = await request(app).get(
      `/api/v1/companies/${randomUUID()}/subscription`,
    );
    assert.equal(res.status, 401);
  });
});

describe("subscriptions against a real database", { skip: !hasDb }, () => {
  before(async () => {
    const prisma = getPrisma();
    await prisma.plan.createMany({
      data: [
        {
          key: plans.basic,
          name: `Basic ${run}`,
          monthlyPriceCents: 1000,
          yearlyPriceCents: 10000,
          trialDays: 14,
          isPublic: true,
          sortOrder: 900,
          limits: { establishments: 1, members: 2 },
        },
        {
          key: plans.pro,
          name: `Pro ${run}`,
          monthlyPriceCents: 3000,
          yearlyPriceCents: 30000,
          trialDays: 14,
          isPublic: true,
          sortOrder: 901,
          limits: {
            establishments: 3,
            members: 10,
            mobileMoneyIntegration: true,
          },
        },
      ],
    });
    await prisma.exchangeRate.deleteMany({ where: { country: "CD" } });

    const user = await prisma.user.create({
      data: {
        name: "Billing owner",
        email,
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
        passwordHash: await hashPassword(PASSWORD),
      },
    });
    state.userId = user.id;
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({
        email,
        password: PASSWORD,
        device: { id: randomUUID(), name: "CI", platform: "linux" },
      });
    assert.equal(login.status, 200);
    state.token = login.body.data.tokens.accessToken;
  });

  after(async () => {
    const prisma = getPrisma();
    await prisma.company.deleteMany({ where: { createdById: state.userId } });
    await prisma.payment.deleteMany({
      where: { id: { in: deposits.map((d) => d.id) } },
    });
    await prisma.plan.deleteMany({
      where: { key: { in: Object.values(plans) } },
    });
    await prisma.user.deleteMany({ where: { email } });
    await disconnectPrisma();
  });

  it("starts a trial on the chosen plan", async () => {
    const res = await as("post", "/companies").send({
      name: `Boutique ${run}`,
      businessType: "SHOP",
      country: "CD",
      city: "Goma",
      currency: "CDF",
      timezone: "Africa/Lubumbashi",
      planKey: plans.basic,
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    state.companyId = res.body.data.id;

    const got = await as("get", sub());
    assert.equal(got.status, 200, JSON.stringify(got.body));
    const view = got.body.data;
    assert.equal(view.status, "TRIALING");
    assert.equal(view.access, "FULL");
    assert.equal(view.plan.key, plans.basic);
    assert.equal(view.daysLeft, 14);
    assert.deepEqual(view.usage.establishments, { used: 1, limit: 1 });
    assert.deepEqual(view.usage.members, { used: 1, limit: 2 });
  });

  it("gives each owner one free trial and lists each business's status", async () => {
    const options = await as("get", "/companies/options");
    assert.equal(options.status, 200);
    assert.equal(options.body.data.trialAvailable, false);

    const res = await as("post", "/companies").send({
      name: `Second shop ${run}`,
      businessType: "SHOP",
      country: "CD",
      city: "Goma",
      currency: "CDF",
      timezone: "Africa/Lubumbashi",
      planKey: plans.basic,
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const second = await as(
      "get",
      `/companies/${res.body.data.id}/subscription`,
    );
    assert.equal(second.body.data.status, "INCOMPLETE");
    assert.equal(second.body.data.trialEndsAt, null);
    assert.ok(second.body.data.graceEndsAt);

    const list = await as("get", "/companies");
    const byId = new Map(list.body.data.map((c) => [c.id, c]));
    assert.deepEqual(byId.get(state.companyId).billing, {
      status: "TRIALING",
      access: "FULL",
    });
    assert.deepEqual(byId.get(res.body.data.id).billing, {
      status: "INCOMPLETE",
      access: "FULL",
    });
  });

  it("refuses an unknown plan and a feature the plan lacks", async () => {
    const base = {
      name: `Other ${run}`,
      businessType: "SHOP",
      country: "CD",
      city: "Goma",
      currency: "CDF",
      timezone: "Africa/Lubumbashi",
    };
    const unknown = await as("post", "/companies").send({
      ...base,
      planKey: `nope-${run}`,
    });
    assert.equal(unknown.status, 404);
    assert.equal(unknown.body.error.code, "PLAN_NOT_FOUND");

    const extra = await as("post", "/companies").send({
      ...base,
      currency: "USD",
      secondaryCurrencies: ["CDF"],
      planKey: plans.basic,
    });
    assert.equal(extra.status, 403);
    assert.equal(extra.body.error.code, "PLAN_FEATURE_UNAVAILABLE");
  });

  it("enforces the plan's limits", async () => {
    const place = await as(
      "post",
      `/companies/${state.companyId}/establishments`,
    ).send({ name: "Annexe", type: "BAR" });
    assert.equal(place.status, 403);
    assert.equal(place.body.error.code, "PLAN_LIMIT_REACHED");
    assert.equal(place.body.error.details.key, "establishments");

    const invite = (to) =>
      as("post", `/companies/${state.companyId}/invitations`).send({
        email: to,
        role: "CASHIER",
        allEstablishments: true,
      });
    const first = await invite(`a-${run}@test.moyopos.com`);
    assert.equal(first.status, 201, JSON.stringify(first.body));
    const second = await invite(`b-${run}@test.moyopos.com`);
    assert.equal(second.status, 403);
    assert.equal(second.body.error.code, "PLAN_LIMIT_REACHED");
    assert.equal(second.body.error.details.key, "members");

    const account = await as(
      "put",
      `/companies/${state.companyId}/payments/account`,
    ).send({ environment: "SANDBOX", apiToken: "x".repeat(40) });
    assert.equal(account.status, 403);
    assert.equal(account.body.error.code, "PLAN_FEATURE_UNAVAILABLE");
  });

  it("needs an exchange rate, then quotes in the local currency", async () => {
    const missing = await as("get", sub("/quote?billingCycle=MONTHLY"));
    assert.equal(missing.status, 409);
    assert.equal(missing.body.error.code, "EXCHANGE_RATE_MISSING");

    await getPrisma().exchangeRate.create({
      data: { country: "CD", currency: "CDF", rate: "2850" },
    });
    const res = await as("get", sub("/quote?billingCycle=MONTHLY"));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.amountUsd, 10);
    assert.deepEqual(res.body.data.amount, { value: 28500, currency: "CDF" });
    assert.equal(res.body.data.exchangeRate, "2850");
  });

  it("pays during the trial and starts the period at its end", async () => {
    const before = (await as("get", sub())).body.data;
    const res = await as("post", sub("/checkout"))
      .set("Idempotency-Key", `checkout-${run}`)
      .send({ billingCycle: "MONTHLY", phoneNumber });
    assert.equal(res.status, 202, JSON.stringify(res.body));
    assert.equal(deposits.at(-1).amount, 2850000);
    assert.equal(deposits.at(-1).purpose, "SUBSCRIPTION");
    assert.equal(deposits.at(-1).onPlatformAccount, true);

    const replay = await as("post", sub("/checkout"))
      .set("Idempotency-Key", `checkout-${run}`)
      .send({ billingCycle: "MONTHLY", phoneNumber });
    assert.equal(replay.status, 202);
    assert.equal(replay.body.data.invoice.id, res.body.data.invoice.id);

    const other = await as("post", sub("/checkout"))
      .set("Idempotency-Key", `other-${run}`)
      .send({ billingCycle: "MONTHLY", phoneNumber });
    assert.equal(other.status, 409);
    assert.equal(other.body.error.code, "SUBSCRIPTION_PAYMENT_PENDING");

    await finish(res.body.data.payment.id);

    const after = (await as("get", sub())).body.data;
    assert.equal(after.status, "ACTIVE");
    assert.equal(after.billingCycle, "MONTHLY");
    assert.ok(
      new Date(after.currentPeriodEnd) > new Date(before.currentPeriodEnd),
    );
    assert.equal(after.pendingInvoice, null);

    const invoice = await as(
      "get",
      sub(`/invoices/${res.body.data.invoice.id}`),
    );
    assert.equal(invoice.body.data.status, "PAID");
    assert.equal(
      invoice.body.data.periodStart,
      before.currentPeriodEnd,
      "the paid month starts when the trial ends",
    );

    const audit = await getPrisma().auditLog.findFirst({
      where: { companyId: state.companyId, action: "subscription.paid" },
    });
    assert.ok(audit);
  });

  it("numbers the paid invoice and emails its invoice and receipt", async () => {
    const invoice = await getPrisma().subscriptionInvoice.findFirst({
      where: { companyId: state.companyId, status: "PAID" },
      include: { payment: true },
    });
    assert.match(invoice.number, /^[A-HJKMNP-TV-Z]{8}-0001$/);
    assert.match(invoice.payment.receiptNumber, /^\d{4}-\d{4}-\d{4}$/);

    const [mail] = emailsQueued("billing-document").filter(
      ([, , data]) =>
        data.variables.documents[0].filename ===
        `Invoice-${invoice.number}.pdf`,
    );
    assert.ok(mail, "the invoice and receipt were queued");
    assert.equal(mail[2].to, email);
    assert.equal(mail[3].jobId, `billing-${invoice.id}-0`);
    assert.deepEqual(
      mail[2].variables.documents.map((d) => d.filename),
      [
        `Invoice-${invoice.number}.pdf`,
        `Receipt-${invoice.payment.receiptNumber}.pdf`,
      ],
    );
    assert.equal(
      emailsQueued("subscription-notice").filter(
        ([, , data]) => data.variables.kind === "payment_succeeded",
      ).length,
      0,
      "no separate notice when the documents go out",
    );

    for (const which of ["invoice", "receipt"]) {
      const pdf = await as("get", sub(`/invoices/${invoice.id}/${which}.pdf`))
        .buffer(true)
        .parse(binary);
      assert.equal(pdf.status, 200);
      assert.equal(pdf.headers["content-type"], "application/pdf");
      assert.equal(pdf.headers["cache-control"], "private, no-store");
      assert.match(
        pdf.headers["content-disposition"],
        which === "invoice"
          ? /^attachment; filename="Invoice-[A-Z]{8}-\d{4}\.pdf"$/
          : /^attachment; filename="Receipt-\d{4}-\d{4}-\d{4}\.pdf"$/,
      );
      assert.equal(pdf.body.subarray(0, 5).toString(), "%PDF-");
    }

    const missing = await as(
      "get",
      sub(`/invoices/${randomUUID()}/invoice.pdf`),
    );
    assert.equal(missing.status, 404);
    assert.equal(missing.body.error.code, "INVOICE_NOT_FOUND");
  });

  it("doesn't renew early outside the last 30 days", async () => {
    const res = await as("get", sub("/quote?billingCycle=MONTHLY"));
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "SUBSCRIPTION_NOT_DUE");
  });

  it("upgrades for the prorated difference", async () => {
    const res = await as("post", sub("/upgrade"))
      .set("Idempotency-Key", `upgrade-${run}`)
      .send({ planKey: plans.pro, phoneNumber });
    assert.equal(res.status, 202, JSON.stringify(res.body));
    const { amountUsd } = res.body.data.invoice;
    assert.ok(amountUsd > 0 && amountUsd <= 40, String(amountUsd));
    await finish(res.body.data.payment.id);

    const view = (await as("get", sub())).body.data;
    assert.equal(view.plan.key, plans.pro);
    assert.equal(view.usage.establishments.limit, 3);
  });

  it("schedules a downgrade for the next renewal and can cancel it", async () => {
    const res = await as("put", sub("/plan")).send({ planKey: plans.basic });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.plan.key, plans.pro);
    assert.equal(res.body.data.scheduledPlan.key, plans.basic);

    const up = await as("post", sub("/upgrade"))
      .set("Idempotency-Key", `blocked-${run}`)
      .send({ planKey: plans.pro, phoneNumber });
    assert.equal(up.status, 409);
    assert.equal(up.body.error.code, "PLAN_CHANGE_SCHEDULED");

    const undo = await as("delete", sub("/scheduled-change"));
    assert.equal(undo.status, 200);
    assert.equal(undo.body.data.scheduledPlan, null);
  });

  it("turns renewal off and on", async () => {
    const off = await as("post", sub("/cancel"));
    assert.equal(off.status, 200, JSON.stringify(off.body));
    assert.equal(off.body.data.cancelAtPeriodEnd, true);
    const on = await as("post", sub("/resume"));
    assert.equal(on.body.data.cancelAtPeriodEnd, false);
  });

  it("marks a failed payment's invoice as failed", async () => {
    await getPrisma().subscription.update({
      where: { companyId: state.companyId },
      data: { currentPeriodEnd: new Date(Date.now() + 5 * DAY_MS) },
    });
    const res = await as("post", sub("/checkout"))
      .set("Idempotency-Key", `fail-${run}`)
      .send({ billingCycle: "MONTHLY", phoneNumber });
    assert.equal(res.status, 202, JSON.stringify(res.body));
    await finish(res.body.data.payment.id, "FAILED");

    const invoice = await as(
      "get",
      sub(`/invoices/${res.body.data.invoice.id}`),
    );
    assert.equal(invoice.body.data.status, "FAILED");
    assert.equal((await as("get", sub())).body.data.plan.key, plans.pro);
    const pdf = await as(
      "get",
      sub(`/invoices/${res.body.data.invoice.id}/receipt.pdf`),
    );
    assert.equal(pdf.status, 409);
    assert.equal(pdf.body.error.code, "INVOICE_NOT_PAID");

    const list = await as("get", sub("/invoices"));
    assert.equal(list.status, 200);
    assert.equal(list.body.meta.total, 3);
  });

  it("lists the providers and checks the chosen one before charging", async () => {
    const options = await as("get", sub("/payment-options"));
    assert.equal(options.status, 200, JSON.stringify(options.body));
    assert.equal(options.body.data.currency, "CDF");
    assert.equal(options.body.data.providers[0].provider, "VODACOM_MPESA_COD");

    const before = deposits.length;
    const closed = await as("post", sub("/checkout"))
      .set("Idempotency-Key", `closed-${run}`)
      .send({ billingCycle: "MONTHLY", phoneNumber, provider: "airtel_cod" });
    assert.equal(closed.status, 409);
    assert.equal(closed.body.error.code, "PAYMENT_PROVIDER_CLOSED");
    assert.equal(deposits.length, before);
    assert.deepEqual(providerChecks.at(-1), {
      country: "CD",
      currency: "CDF",
      provider: "AIRTEL_COD",
      amountMinor: providerChecks.at(-1).amountMinor,
    });
    // The refused attempt leaves no pending invoice behind.
    assert.equal(
      await getPrisma().subscriptionInvoice.count({
        where: { companyId: state.companyId, status: "PENDING" },
      }),
      0,
    );
  });

  it("needs Turnstile to pay", async () => {
    const send = (token) => {
      const req = request(app)
        .post(`/api/v1${sub("/checkout")}`)
        .set("Authorization", `Bearer ${state.token}`)
        .set("Idempotency-Key", `turnstile-${run}`);
      if (token) req.set("X-Turnstile-Token", token);
      return req.send({ billingCycle: "MONTHLY", phoneNumber });
    };
    const missing = await send();
    assert.equal(missing.status, 403);
    assert.equal(missing.body.error.code, "TURNSTILE_REQUIRED");
    const wrong = await send("bad");
    assert.equal(wrong.status, 403);
    assert.equal(wrong.body.error.code, "TURNSTILE_FAILED");
    const upgrade = await request(app)
      .post(`/api/v1${sub("/upgrade")}`)
      .set("Authorization", `Bearer ${state.token}`)
      .set("Idempotency-Key", `turnstile-up-${run}`)
      .send({ planKey: plans.pro, phoneNumber });
    assert.equal(upgrade.body.error.code, "TURNSTILE_REQUIRED");
    // The quote and the provider list don't need it.
    const options = await request(app)
      .get(`/api/v1${sub("/payment-options")}`)
      .set("Authorization", `Bearer ${state.token}`);
    assert.equal(options.status, 200);
  });

  it("sends the reminder once per stage", async () => {
    const prisma = getPrisma();
    await prisma.subscription.update({
      where: { companyId: state.companyId },
      data: { currentPeriodEnd: new Date(Date.now() + 2.5 * DAY_MS) },
    });
    await subscriptions.tick();
    const saved = await prisma.subscription.findUnique({
      where: { companyId: state.companyId },
    });
    assert.equal(saved.reminderStage, 2);
    const notes = await prisma.notification.count({
      where: { userId: state.userId, type: "billing.renewal_due" },
    });
    assert.equal(notes, 1);

    await subscriptions.tick();
    assert.equal(
      await prisma.notification.count({
        where: { userId: state.userId, type: "billing.renewal_due" },
      }),
      1,
    );
  });

  it("becomes read-only after the grace period", async () => {
    const prisma = getPrisma();
    await prisma.subscription.update({
      where: { companyId: state.companyId },
      data: { currentPeriodEnd: new Date(Date.now() - 8 * DAY_MS) },
    });
    const view = (await as("get", sub())).body.data;
    assert.equal(view.status, "READ_ONLY");
    assert.equal(view.access, "READ_ONLY");

    const blocked = await as("patch", `/companies/${state.companyId}`).send({
      city: "Bukavu",
    });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.error.code, "SUBSCRIPTION_READ_ONLY");
    assert.equal(
      (await as("get", `/companies/${state.companyId}`)).status,
      200,
    );

    await subscriptions.tick();
    const saved = await prisma.subscription.findUnique({
      where: { companyId: state.companyId },
    });
    assert.equal(saved.status, "READ_ONLY");
    assert.equal(
      await prisma.notification.count({
        where: { userId: state.userId, type: "billing.read_only" },
      }),
      1,
    );
  });

  it("pays again from read-only and starts a new period now", async () => {
    const res = await as("post", sub("/checkout"))
      .set("Idempotency-Key", `renew-${run}`)
      .send({ billingCycle: "MONTHLY", phoneNumber });
    assert.equal(res.status, 202, JSON.stringify(res.body));
    await finish(res.body.data.payment.id);

    const view = (await as("get", sub())).body.data;
    assert.equal(view.status, "ACTIVE");
    assert.ok(view.daysLeft >= 28);
    const ok = await as("patch", `/companies/${state.companyId}`).send({
      city: "Bukavu",
    });
    assert.equal(ok.status, 200);
  });

  it("pays ahead for a smaller plan and switches when its period starts", async () => {
    const prisma = getPrisma();
    const scheduled = await as("put", sub("/plan")).send({
      planKey: plans.basic,
    });
    assert.equal(scheduled.status, 200, JSON.stringify(scheduled.body));
    await prisma.subscription.update({
      where: { companyId: state.companyId },
      data: { currentPeriodEnd: new Date(Date.now() + 10 * DAY_MS) },
    });

    // No plan in the body: the renewal is for the scheduled plan.
    const res = await as("post", sub("/checkout"))
      .set("Idempotency-Key", `ahead-${run}`)
      .send({ billingCycle: "MONTHLY", phoneNumber });
    assert.equal(res.status, 202, JSON.stringify(res.body));
    assert.equal(res.body.data.invoice.plan.key, plans.basic);
    await finish(res.body.data.payment.id);

    const view = (await as("get", sub())).body.data;
    assert.equal(view.plan.key, plans.pro, "the paid pro month continues");
    assert.equal(view.scheduledPlan.key, plans.basic);
    assert.ok(view.daysLeft > 35);

    const undo = await as("delete", sub("/scheduled-change"));
    assert.equal(undo.status, 409);
    assert.equal(undo.body.error.code, "PLAN_CHANGE_PAID");

    // The basic month starts: the hourly job switches the plan.
    await prisma.subscriptionInvoice.update({
      where: { id: res.body.data.invoice.id },
      data: { periodStart: new Date(Date.now() - 60_000) },
    });
    await subscriptions.tick();
    const switched = (await as("get", sub())).body.data;
    assert.equal(switched.plan.key, plans.basic);
    assert.equal(switched.scheduledPlan, null);
  });
});
