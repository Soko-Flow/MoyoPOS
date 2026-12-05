require("./helpers/setup");
const hasDb = Boolean(process.env.TEST_DATABASE_URL);
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "";
process.env.AUTH_ACCESS_TOKEN_SECRET = Buffer.alloc(32, 7).toString("base64");
process.env.AUTH_OTP_PEPPER = Buffer.alloc(32, 9).toString("base64");
process.env.AUTH_MFA_ENCRYPTION_KEY = Buffer.alloc(32, 5).toString("base64");
process.env.PAYMENTS_ENCRYPTION_KEY = Buffer.alloc(32, 3).toString("base64");
process.env.PUBLIC_API_URL = "https://api.test.moyopos.com";
process.env.AUTH_RATE_LIMIT_MAX = "1000";
process.env.GEOIP_DB_PATH = "";

const { randomUUID } = require("node:crypto");
const { describe, it, before, after, mock } = require("node:test");
const assert = require("node:assert/strict");

const queues = require("../src/queues");
const enqueued = mock.method(queues, "enqueue", () =>
  Promise.resolve({ id: "1" }),
);

const geocoder = require("../src/lib/geocoder");
mock.method(geocoder, "geocode", () =>
  Promise.resolve({ latitude: -1.6585, longitude: 29.2205, precision: "CITY" }),
);

// pawaPay itself is replaced by this fake.
const pawapay = require("../src/lib/pawapay");
const lookups = new Map();
const fake = {
  environment: "sandbox",
  // Shaped like GET /v2/active-conf. The callback URLs point at Moyo once the
  // account id is known, like a business that followed the setup steps.
  activeConfiguration: mock.fn(() => {
    const url = (kind) =>
      state.accountId
        ? `https://api.test.moyopos.com/api/v1/webhooks/pawapay/${state.accountId}/${kind}`
        : null;
    return Promise.resolve({
      companyName: "Boutique Goma",
      signatureConfiguration: {
        signedRequestsOnly: true,
        signedCallbacks: true,
      },
      countries: [
        {
          country: "COD",
          displayName: { en: "DR Congo" },
          prefix: "243",
          providers: [
            {
              provider: "VODACOM_MPESA_COD",
              displayName: "Vodacom M-Pesa",
              nameDisplayedToCustomer: "BOUTIQUE GOMA",
              currencies: [
                {
                  currency: "USD",
                  operationTypes: {
                    DEPOSIT: {
                      minTransactionLimit: "1",
                      maxTransactionLimit: "1000",
                      decimalsInAmount: "TWO_PLACES",
                      status: "OPERATIONAL",
                      pinPrompt: "AUTOMATIC",
                      callbackUrl: url("deposits"),
                    },
                    REFUND: {
                      minTransactionLimit: "1",
                      maxTransactionLimit: "1000",
                      decimalsInAmount: "TWO_PLACES",
                      status: "OPERATIONAL",
                      callbackUrl: url("refunds"),
                    },
                  },
                },
              ],
            },
          ],
        },
      ],
    });
  }),
  walletBalances: mock.fn(() =>
    Promise.resolve({
      balances: [
        { country: "COD", currency: "USD", balance: "1250.5", provider: "" },
      ],
    }),
  ),
  availability: mock.fn(() =>
    Promise.resolve([
      {
        country: "COD",
        providers: [
          {
            provider: "VODACOM_MPESA_COD",
            operationTypes: [
              { operationType: "DEPOSIT", status: "OPERATIONAL" },
            ],
          },
          {
            provider: "AIRTEL_COD",
            operationTypes: [{ operationType: "DEPOSIT", status: "CLOSED" }],
          },
        ],
      },
    ]),
  ),
  predictProvider: mock.fn((phoneNumber) =>
    Promise.resolve({
      country: "COD",
      provider: "VODACOM_MPESA_COD",
      phoneNumber,
    }),
  ),
  initiateDeposit: mock.fn((body) =>
    Promise.resolve({ depositId: body.depositId, status: "ACCEPTED" }),
  ),
  initiateRefund: mock.fn((body) =>
    Promise.resolve({ refundId: body.refundId, status: "ACCEPTED" }),
  ),
  getDeposit: mock.fn((id) => Promise.resolve(lookups.get(id) ?? null)),
  getRefund: mock.fn((id) => Promise.resolve(lookups.get(id) ?? null)),
};
const createClient = mock.method(pawapay, "createClient", () => fake);
const verify = mock.method(pawapay, "verifyCallback", () =>
  Promise.resolve({ valid: true, signed: true }),
);

const request = require("supertest");
const app = require("../app");
const { getPrisma, disconnectPrisma } = require("../src/lib/database");
const { hashPassword } = require("../src/modules/auth/utils/password");
const payments = require("../src/modules/payments/services/payments.service");
const { TEST_PLAN, ensureTestPlan } = require("./helpers/plans");

const PASSWORD = "Integration-Pass-01";
const TOKEN = "pawapay-sandbox-token-0123456789-abcd";
const run = randomUUID().slice(0, 8);
const email = `payments-${run}@test.moyopos.com`;
const state = {};

const as = (method, path) =>
  request(app)
    [method](`/api/v1${path}`)
    .set("Authorization", `Bearer ${state.token}`);
const pay = (method, path = "") =>
  as(method, `/companies/${state.companyId}/payments${path}`);
const callback = (body, kind = "deposits", scope = state.accountId) =>
  request(app).post(`/api/v1/webhooks/pawapay/${scope}/${kind}`).send(body);
const deposit = (key) =>
  pay("post", "/deposits")
    .set("Idempotency-Key", key)
    .send({ amount: 1500, currency: "USD", phoneNumber: "+243970000000" });

describe("payments without a session", () => {
  it("needs a signed-in user", async () => {
    const res = await request(app).get(
      `/api/v1/companies/${randomUUID()}/payments`,
    );
    assert.equal(res.status, 401);
  });
});

describe("payments against a real database", { skip: !hasDb }, () => {
  before(async () => {
    const prisma = getPrisma();
    await ensureTestPlan(prisma);
    const user = await prisma.user.create({
      data: {
        name: "Payments owner",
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

    const company = await as("post", "/companies").send({
      name: `Boutique ${run}`,
      businessType: "SHOP",
      country: "CD",
      city: "Goma",
      currency: "USD",
      timezone: "Africa/Lubumbashi",
      planKey: TEST_PLAN,
    });
    assert.equal(company.status, 201);
    state.companyId = company.body.data.id;
  });

  after(async () => {
    const prisma = getPrisma();
    await prisma.payment.deleteMany({
      where: { companyId: state.companyId, kind: "REFUND" },
    });
    await prisma.payment.deleteMany({ where: { companyId: state.companyId } });
    await prisma.company.deleteMany({ where: { createdById: state.userId } });
    await prisma.user.deleteMany({ where: { email } });
    await disconnectPrisma();
  });

  it("has no account at first", async () => {
    const res = await pay("get", "/account");
    assert.equal(res.status, 200);
    assert.equal(res.body.data, null);
  });

  it("refuses a token pawaPay rejects", async () => {
    fake.activeConfiguration.mock.mockImplementationOnce(() =>
      Promise.reject(
        new pawapay.PawapayError("Refused", {
          code: "PAWAPAY_AUTH_FAILED",
          httpStatus: 401,
        }),
      ),
    );
    const res = await pay("put", "/account").send({
      environment: "SANDBOX",
      apiToken: TOKEN,
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "PAWAPAY_TOKEN_INVALID");
  });

  it("connects an account and keeps the token encrypted", async () => {
    const res = await pay("put", "/account").send({
      environment: "SANDBOX",
      apiToken: TOKEN,
    });
    assert.equal(res.status, 200);
    const account = res.body.data;
    state.accountId = account.id;
    assert.equal(account.status, "ACTIVE");
    assert.equal(account.tokenHint, "…abcd");
    assert.match(account.signing.publicKey, /^-----BEGIN PUBLIC KEY-----/);
    assert.equal(account.signing.signRequests, false);
    assert.equal(
      account.callbackUrls.deposits,
      `https://api.test.moyopos.com/api/v1/webhooks/pawapay/${account.id}/deposits`,
    );
    assert.equal(account.pawapayCompanyName, "Boutique Goma");
    assert.deepEqual(account.countries, [
      {
        country: "COD",
        providers: [
          {
            provider: "VODACOM_MPESA_COD",
            displayName: "Vodacom M-Pesa",
            currencies: ["USD"],
            operations: ["DEPOSIT", "REFUND"],
          },
        ],
      },
    ]);
    // pawaPay doesn't point at Moyo yet and signing isn't on.
    const steps = Object.fromEntries(
      account.setup.steps.map((s) => [s.key, s.status]),
    );
    assert.equal(account.setup.ready, false);
    assert.equal(steps.requestSigning, "TODO");
    assert.equal(steps.depositsCallback, "TODO");
    assert.equal(steps.payoutsCallback, "NOT_USED");
    assert.ok(!JSON.stringify(res.body).includes(TOKEN));

    const prisma = getPrisma();
    const row = await prisma.pawapayAccount.findUnique({
      where: { companyId: state.companyId },
    });
    assert.ok(!row.apiTokenBox.includes(TOKEN));
    assert.ok(!row.signingKeyBox.includes("PRIVATE KEY"));
    const audit = await prisma.auditLog.findMany({
      where: { companyId: state.companyId },
    });
    assert.ok(audit.some((a) => a.action === "payments.account_connected"));
  });

  it("refuses to turn request signing on until pawaPay accepts the key", async () => {
    fake.activeConfiguration.mock.mockImplementationOnce(() =>
      Promise.reject(
        new pawapay.PawapayError("Refused", {
          code: "PAWAPAY_AUTH_FAILED",
          httpStatus: 403,
          failureCode: "HTTP_SIGNATURE_ERROR",
        }),
      ),
    );
    const res = await pay("patch", "/account").send({ signRequests: true });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "PAWAPAY_SIGNATURE_REJECTED");
    const account = await pay("get", "/account");
    assert.equal(account.body.data.signing.signRequests, false);
  });

  it("turns request signing on", async () => {
    const res = await pay("patch", "/account").send({ signRequests: true });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.signing.signRequests, true);
  });

  it("shows the setup as done once pawaPay points at Moyo", async () => {
    const res = await pay("post", "/account/test");
    assert.equal(res.status, 200);
    assert.equal(
      res.body.data.setup.ready,
      true,
      JSON.stringify(res.body.data.setup),
    );
  });

  it("shows providers and limits without the callback URLs", async () => {
    const res = await pay("get", "/account/configuration");
    assert.equal(res.status, 200);
    assert.ok(!JSON.stringify(res.body).includes("callbackUrl"));
    const [country] = res.body.data.countries;
    const [provider] = country.providers;
    assert.equal(provider.nameDisplayedToCustomer, "BOUTIQUE GOMA");
    assert.deepEqual(provider.currencies[0].operations.DEPOSIT, {
      status: "OPERATIONAL",
      minAmount: "1",
      maxAmount: "1000",
      decimalsInAmount: "TWO_PLACES",
      authType: null,
      pinPrompt: "AUTOMATIC",
      pinPromptInstructions: null,
    });
  });

  it("shows the wallet balances, cached for a minute", async () => {
    const calls = fake.walletBalances.mock.callCount();
    const res = await pay("get", "/account/wallets");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data.balances, [
      { country: "COD", currency: "USD", balance: "1250.5", provider: null },
    ]);
    await pay("get", "/account/wallets");
    assert.equal(fake.walletBalances.mock.callCount(), calls + 1);

    const bad = await pay("get", "/account/wallets?country=CD");
    assert.equal(bad.status, 422);
  });

  it("shows availability for the account's own providers", async () => {
    const res = await pay("get", "/account/availability?operationType=DEPOSIT");
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data.countries, [
      {
        country: "COD",
        providers: [
          {
            provider: "VODACOM_MPESA_COD",
            operations: { DEPOSIT: "OPERATIONAL" },
          },
        ],
      },
    ]);
    const args = fake.availability.mock.calls.at(-1).arguments[0];
    assert.deepEqual(args, { country: undefined, operationType: "DEPOSIT" });
  });

  it("refuses a deposit below the provider's minimum", async () => {
    const calls = fake.initiateDeposit.mock.callCount();
    const res = await pay("post", "/deposits")
      .set("Idempotency-Key", `dep-${run}-small`)
      .send({ amount: 50, currency: "USD", phoneNumber: "+243970000000" });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "PAYMENT_AMOUNT_OUT_OF_RANGE");
    assert.deepEqual(res.body.error.details, {
      min: 100,
      max: 100000,
      currency: "USD",
    });
    assert.equal(fake.initiateDeposit.mock.callCount(), calls);
  });

  it("needs an idempotency key for a deposit", async () => {
    const res = await pay("post", "/deposits").send({
      amount: 1500,
      currency: "USD",
      phoneNumber: "+243970000000",
    });
    assert.equal(res.status, 422);
  });

  it("collects a deposit once per idempotency key", async () => {
    const key = `dep-${run}-1`;
    const first = await deposit(key);
    assert.equal(first.status, 201);
    assert.equal(first.body.data.status, "ACCEPTED");
    assert.equal(first.body.data.provider, "VODACOM_MPESA_COD");
    assert.equal(first.body.data.amount, 1500);

    const sent = fake.initiateDeposit.mock.calls.at(-1).arguments[0];
    assert.equal(sent.amount, "15");
    assert.equal(sent.payer.accountDetails.phoneNumber, "243970000000");

    // The account signs requests now: the client got the decrypted key.
    const options = createClient.mock.calls.at(-1).arguments[0];
    assert.equal(options.apiToken, TOKEN);
    assert.match(options.signingPrivateKey, /^-----BEGIN PRIVATE KEY-----/);

    const calls = fake.initiateDeposit.mock.callCount();
    const again = await deposit(key);
    assert.equal(again.body.data.id, first.body.data.id);
    assert.equal(fake.initiateDeposit.mock.callCount(), calls);
    state.depositId = first.body.data.id;
  });

  it("completes a deposit from a signed callback", async () => {
    const res = await callback({
      depositId: state.depositId,
      status: "COMPLETED",
      amount: "15",
      currency: "USD",
      country: "COD",
      providerTransactionId: "PTX-1",
      payer: {
        type: "MMO",
        accountDetails: {
          phoneNumber: "243970000000",
          provider: "VODACOM_MPESA_COD",
        },
      },
    });
    assert.equal(res.status, 200);

    const detail = await pay("get", `/${state.depositId}`);
    assert.equal(detail.body.data.status, "COMPLETED");
    assert.equal(detail.body.data.providerTransactionId, "PTX-1");
    assert.deepEqual(
      detail.body.data.events.map((e) => e.status),
      ["ACCEPTED", "COMPLETED"],
    );
    assert.ok(
      enqueued.mock.calls.some(
        (c) =>
          c.arguments[1] === "settle-payment" &&
          c.arguments[2].paymentId === state.depositId,
      ),
    );

    await callback({
      depositId: state.depositId,
      status: "COMPLETED",
      amount: "15",
      currency: "USD",
    });
    const again = await pay("get", `/${state.depositId}`);
    assert.equal(again.body.data.events.length, 2);
  });

  it("rejects a callback with a bad signature", async () => {
    verify.mock.mockImplementationOnce(() =>
      Promise.resolve({ valid: false, signed: true, reason: "signature" }),
    );
    const res = await callback({
      depositId: state.depositId,
      status: "FAILED",
    });
    assert.equal(res.status, 403);
  });

  it("answers 200 to callbacks for unknown payments", async () => {
    const res = await callback({
      depositId: randomUUID(),
      status: "COMPLETED",
    });
    assert.equal(res.status, 200);
  });

  it("ignores a callback sent to another account's URL", async () => {
    const res = await deposit(`dep-${run}-4`);
    const id = res.body.data.id;
    const other = await callback(
      { depositId: id, status: "COMPLETED", amount: "15", currency: "USD" },
      "deposits",
      "platform",
    );
    assert.equal(other.status, 200);
    const wrongKind = await callback(
      { refundId: id, status: "COMPLETED", amount: "15", currency: "USD" },
      "refunds",
    );
    assert.equal(wrongKind.status, 200);
    const detail = await pay("get", `/${id}`);
    assert.equal(detail.body.data.status, "ACCEPTED");

    await callback({
      depositId: id,
      status: "FAILED",
      failureReason: { failureCode: "PAYER_LIMIT_REACHED" },
    });
  });

  it("does not complete a deposit when the amount differs", async () => {
    const res = await deposit(`dep-${run}-2`);
    state.otherId = res.body.data.id;
    await callback({
      depositId: state.otherId,
      status: "COMPLETED",
      amount: "16",
      currency: "USD",
    });
    const detail = await pay("get", `/${state.otherId}`);
    assert.equal(detail.body.data.status, "ACCEPTED");
  });

  it("updates a payment from a status check", async () => {
    lookups.set(state.otherId, {
      depositId: state.otherId,
      status: "FAILED",
      failureReason: {
        failureCode: "PAYER_NOT_FOUND",
        failureMessage: "Unknown wallet",
      },
    });
    const res = await pay("post", `/${state.otherId}/check`);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.status, "FAILED");
    assert.deepEqual(res.body.data.failure, {
      code: "PAYER_NOT_FOUND",
      message: "Unknown wallet",
    });
  });

  it("refunds up to the amount paid", async () => {
    let res = await pay("post", `/${state.depositId}/refunds`).send({
      amount: 2000,
    });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "REFUND_EXCEEDS_PAYMENT");

    res = await pay("post", `/${state.depositId}/refunds`).send({
      amount: 500,
      reason: "Wrong item",
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.kind, "REFUND");
    assert.equal(
      fake.initiateRefund.mock.calls.at(-1).arguments[0].amount,
      "5",
    );
    state.refundIds = [res.body.data.id];

    res = await pay("post", `/${state.depositId}/refunds`).send({});
    assert.equal(res.status, 201);
    assert.equal(res.body.data.amount, 1000);
    state.refundIds.push(res.body.data.id);

    res = await pay("post", `/${state.depositId}/refunds`).send({});
    assert.equal(res.status, 409);

    res = await pay("post", `/${state.otherId}/refunds`).send({});
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "PAYMENT_NOT_REFUNDABLE");
  });

  it("emails sale and refund receipts when the customer gave an email", async () => {
    const prisma = getPrisma();
    const receipt = (paymentId) =>
      enqueued.mock.calls
        .map((c) => c.arguments)
        .filter(
          ([queue, , data, opts]) =>
            queue === "email" &&
            data.template === "billing-document" &&
            opts?.jobId === `receipt-${paymentId}`,
        );
    const complete = async (id) => {
      await prisma.payment.update({
        where: { id },
        data: { status: "COMPLETED", completedAt: new Date() },
      });
      await payments.settle(id);
    };
    const binary = (res, done) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => done(null, Buffer.concat(chunks)));
    };

    const res = await pay("post", "/deposits")
      .set("Idempotency-Key", `dep-${run}-receipt`)
      .send({
        amount: 1500,
        currency: "USD",
        phoneNumber: "+243970000000",
        customerName: "Amani",
        customerEmail: "Amani@Example.com",
      });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.deepEqual(res.body.data.customer, {
      name: "Amani",
      email: "amani@example.com",
    });
    const saleId = res.body.data.id;

    const early = await pay("get", `/${saleId}/receipt.pdf`);
    assert.equal(early.status, 409);
    assert.equal(early.body.error.code, "RECEIPT_NOT_AVAILABLE");

    await complete(saleId);
    const sale = await prisma.payment.findUnique({ where: { id: saleId } });
    assert.match(sale.receiptNumber, /^\d{4}-\d{4}-\d{4}$/);
    const [mail] = receipt(saleId);
    assert.ok(mail, "the receipt was queued");
    assert.equal(mail[2].to, "amani@example.com");
    const [saleDoc] = mail[2].variables.documents;
    assert.equal(saleDoc.kind, "receipt");
    assert.equal(saleDoc.logo, false);
    assert.equal(saleDoc.seller.name, `Boutique ${run}`);
    assert.equal(saleDoc.billTo.name, "Amani");
    assert.equal(saleDoc.filename, `Receipt-${sale.receiptNumber}.pdf`);

    // Without an email the payment still gets a number, but nothing is sent.
    await payments.settle(state.depositId);
    const plain = await prisma.payment.findUnique({
      where: { id: state.depositId },
    });
    assert.ok(plain.receiptNumber);
    assert.equal(receipt(state.depositId).length, 0);

    const refund = await pay("post", `/${saleId}/refunds`).send({
      amount: 500,
    });
    assert.equal(refund.status, 201);
    const refundId = refund.body.data.id;
    await complete(refundId);
    const [refundMail] = receipt(refundId);
    assert.ok(refundMail, "the refund receipt was queued");
    assert.equal(refundMail[2].to, "amani@example.com");
    const [refundDoc] = refundMail[2].variables.documents;
    assert.equal(refundDoc.kind, "refund");
    assert.deepEqual(
      refundDoc.meta.find((m) => m.label === "Original receipt"),
      { label: "Original receipt", value: sale.receiptNumber },
    );

    for (const id of [saleId, refundId]) {
      const pdf = await pay("get", `/${id}/receipt.pdf`)
        .buffer(true)
        .parse(binary);
      assert.equal(pdf.status, 200);
      assert.equal(pdf.headers["content-type"], "application/pdf");
      assert.equal(pdf.body.subarray(0, 5).toString(), "%PDF-");
    }
  });

  it("waits for a lost request, then marks it failed", async () => {
    fake.initiateDeposit.mock.mockImplementationOnce(() =>
      Promise.reject(
        new pawapay.PawapayError("Timeout", {
          code: "PAWAPAY_UNAVAILABLE",
          outcomeUnknown: true,
        }),
      ),
    );
    const res = await deposit(`dep-${run}-3`);
    assert.equal(res.status, 201);
    assert.equal(res.body.data.status, "CREATED");

    const past = new Date(Date.now() - 11 * 60 * 1000);
    await getPrisma().payment.update({
      where: { id: res.body.data.id },
      data: { submittedAt: past, nextCheckAt: past },
    });
    await payments.reconcileDue();

    const detail = await pay("get", `/${res.body.data.id}`);
    assert.equal(detail.body.data.status, "FAILED");
    assert.equal(detail.body.data.failure.code, "NOT_RECEIVED");
  });

  it("keeps the account while payments are in progress", async () => {
    let res = await pay("delete", "/account");
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, "PAYMENTS_PENDING");

    const [first, second] = state.refundIds;
    await callback(
      {
        refundId: first,
        depositId: state.depositId,
        status: "COMPLETED",
        amount: "5",
        currency: "USD",
      },
      "refunds",
    );
    await callback(
      {
        refundId: second,
        depositId: state.depositId,
        status: "COMPLETED",
        amount: "10",
        currency: "USD",
      },
      "refunds",
    );

    res = await pay("delete", "/account");
    assert.equal(res.status, 204);
    assert.equal((await pay("get", "/account")).body.data, null);
  });
});
