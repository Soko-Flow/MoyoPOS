require("./helpers/setup");

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const conf = require("../src/modules/payments/config/pawapay.configuration");

const URLS = {
  deposits: "https://api.moyo.test/api/v1/webhooks/pawapay/acc/deposits",
  payouts: "https://api.moyo.test/api/v1/webhooks/pawapay/acc/payouts",
  refunds: "https://api.moyo.test/api/v1/webhooks/pawapay/acc/refunds",
  checkouts: "https://api.moyo.test/api/v1/webhooks/pawapay/acc/checkouts",
};

const activeConf = (overrides = {}) => ({
  companyName: "Boutique Goma",
  signatureConfiguration: { signedRequestsOnly: true, signedCallbacks: true },
  countries: [
    {
      country: "COD",
      displayName: { en: "DR Congo", fr: "RD Congo" },
      prefix: "243",
      flag: "https://cdn.example/cod.png",
      providers: [
        {
          provider: "VODACOM_MPESA_COD",
          displayName: "Vodacom M-Pesa",
          logo: "https://cdn.example/mpesa.png",
          nameDisplayedToCustomer: "BOUTIQUE GOMA",
          currencies: [
            {
              currency: "USD",
              operationTypes: {
                DEPOSIT: {
                  authType: "PROVIDER_AUTH",
                  pinPrompt: "AUTOMATIC",
                  minTransactionLimit: "1",
                  maxTransactionLimit: "1000",
                  decimalsInAmount: "TWO_PLACES",
                  status: "OPERATIONAL",
                  callbackUrl: URLS.deposits,
                },
                REFUND: {
                  minTransactionLimit: "1",
                  maxTransactionLimit: "1000",
                  decimalsInAmount: "TWO_PLACES",
                  status: "OPERATIONAL",
                  callbackUrl: URLS.refunds,
                },
                REMITTANCE: { status: "OPERATIONAL" },
              },
            },
            {
              currency: "CDF",
              operationTypes: [
                {
                  DEPOSIT: {
                    minTransactionLimit: 100,
                    maxTransactionLimit: "2500000",
                    decimalsInAmount: "NONE",
                    status: "DELAYED",
                    callbackUrl: URLS.deposits,
                  },
                },
              ],
            },
          ],
        },
      ],
    },
  ],
  ...overrides,
});

describe("pawaPay active configuration", () => {
  it("reads the documented shape and the array variant", () => {
    const normalized = conf.normalizeConfiguration(activeConf());
    assert.equal(normalized.companyName, "Boutique Goma");
    assert.deepEqual(normalized.signature, {
      signedRequestsOnly: true,
      signedCallbacks: true,
    });
    const [country] = normalized.countries;
    assert.equal(country.country, "COD");
    assert.deepEqual(country.displayName, { en: "DR Congo", fr: "RD Congo" });
    const [usd, cdf] = country.providers[0].currencies;
    assert.deepEqual(Object.keys(usd.operations), ["DEPOSIT", "REFUND"]);
    assert.equal(usd.operations.DEPOSIT.minAmount, "1");
    assert.equal(usd.operations.DEPOSIT.pinPrompt, "AUTOMATIC");
    assert.equal(cdf.operations.DEPOSIT.minAmount, "100");
    assert.equal(cdf.operations.DEPOSIT.decimalsInAmount, "NONE");
    assert.equal(conf.normalizeConfiguration(null), null);
  });

  it("hides callback URLs from the public view", () => {
    const view = conf.publicConfiguration(
      conf.normalizeConfiguration(activeConf()),
    );
    assert.ok(!JSON.stringify(view).includes("callbackUrl"));
    assert.equal(view.companyName, "Boutique Goma");
  });

  it("checks amounts against the provider's limits", () => {
    const normalized = conf.normalizeConfiguration(activeConf());
    const usd = conf.findOperation(normalized, {
      provider: "VODACOM_MPESA_COD",
      currency: "USD",
      operation: "DEPOSIT",
    });
    assert.equal(conf.checkAmount(usd, 1500, 2), null);
    assert.deepEqual(conf.checkAmount(usd, 50, 2), {
      code: "PAYMENT_AMOUNT_OUT_OF_RANGE",
      min: 100,
      max: 100000,
    });
    assert.equal(
      conf.checkAmount(usd, 100001, 2).code,
      "PAYMENT_AMOUNT_OUT_OF_RANGE",
    );

    const cdf = conf.findOperation(normalized, {
      provider: "VODACOM_MPESA_COD",
      currency: "CDF",
      operation: "DEPOSIT",
    });
    assert.equal(
      conf.checkAmount(cdf, 50050, 2).code,
      "PAYMENT_AMOUNT_DECIMALS",
    );
    assert.equal(conf.checkAmount(cdf, 50000, 2), null);
    assert.equal(conf.checkAmount(null, 1, 2), null);
    assert.equal(
      conf.findOperation(normalized, {
        provider: "AIRTEL_COD",
        currency: "USD",
        operation: "DEPOSIT",
      }),
      null,
    );
    assert.equal(conf.providerCountry(normalized, "VODACOM_MPESA_COD"), "COD");
  });

  it("converts decimal strings to minor units", () => {
    assert.equal(conf.toMinor("12.5", 2), 1250n);
    assert.equal(conf.toMinor("12", 2), 1200n);
    assert.equal(conf.toMinor("12.345", 2), 1234n);
    assert.equal(conf.toMinor("7", 0), 7n);
    assert.equal(conf.toMinor("abc", 2), null);
  });

  it("lists what the business still has to do", () => {
    const account = {
      status: "ACTIVE",
      signRequests: true,
      signingKeyId: "moyo-abc",
      lastError: null,
    };
    const done = conf.setupSteps(
      account,
      conf.normalizeConfiguration(activeConf()),
      URLS,
    );
    assert.equal(done.ready, true);
    assert.equal(
      done.steps.find((s) => s.key === "payoutsCallback").status,
      "NOT_USED",
    );

    const todo = conf.setupSteps(
      { ...account, signRequests: false },
      conf.normalizeConfiguration(
        activeConf({
          signatureConfiguration: {
            signedRequestsOnly: false,
            signedCallbacks: false,
          },
        }),
      ),
      { ...URLS, deposits: "https://elsewhere.test/deposits" },
    );
    assert.equal(todo.ready, false);
    const status = Object.fromEntries(todo.steps.map((s) => [s.key, s.status]));
    assert.deepEqual(status, {
      apiToken: "DONE",
      requestSigning: "TODO",
      signedRequestsOnly: "TODO",
      signedCallbacks: "TODO",
      depositsCallback: "TODO",
      payoutsCallback: "NOT_USED",
      refundsCallback: "DONE",
    });
    assert.deepEqual(
      todo.steps.find((s) => s.key === "depositsCallback").configured,
      [URLS.deposits],
    );
    assert.match(
      todo.steps.find((s) => s.key === "requestSigning").message,
      /moyo-abc/,
    );
  });

  it("reads availability and keeps the account's providers", () => {
    const raw = [
      {
        country: "COD",
        providers: [
          {
            provider: "VODACOM_MPESA_COD",
            operationTypes: [
              { operationType: "DEPOSIT", status: "OPERATIONAL" },
              { operationType: "PAYOUT", status: "DELAYED" },
              { operationType: "REMITTANCE", status: "OPERATIONAL" },
            ],
          },
          {
            provider: "AIRTEL_COD",
            operationTypes: [{ operationType: "DEPOSIT", status: "CLOSED" }],
          },
        ],
      },
      { country: "ZMB", providers: [{ provider: "MTN_MOMO_ZMB" }] },
    ];
    assert.deepEqual(
      conf.normalizeAvailability(raw, {
        providers: new Set(["VODACOM_MPESA_COD"]),
      }),
      [
        {
          country: "COD",
          providers: [
            {
              provider: "VODACOM_MPESA_COD",
              operations: { DEPOSIT: "OPERATIONAL", PAYOUT: "DELAYED" },
            },
          ],
        },
      ],
    );
    assert.equal(conf.normalizeAvailability(raw)[0].providers.length, 2);
    assert.deepEqual(conf.normalizeAvailability({ not: "an array" }), []);
  });

  it("reads wallet balances", () => {
    assert.deepEqual(
      conf.normalizeBalances({
        balances: [
          {
            country: "COD",
            currency: "USD",
            balance: "21798.03",
            provider: "",
          },
          {
            country: "COD",
            currency: "CDF",
            balance: 1000,
            provider: "AIRTEL_COD",
          },
          { currency: "XOF" },
        ],
      }),
      [
        {
          country: "COD",
          currency: "USD",
          balance: "21798.03",
          provider: null,
        },
        {
          country: "COD",
          currency: "CDF",
          balance: "1000",
          provider: "AIRTEL_COD",
        },
      ],
    );
  });
});
