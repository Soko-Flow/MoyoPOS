require("./helpers/setup");

const { describe, it, beforeEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const pawapay = require("../src/lib/pawapay");
const platform = require("../src/modules/payments/services/platform.service");

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);

// Shaped like GET /v2/active-conf for DR Congo.
const conf = {
  companyName: "Moyo",
  countries: [
    {
      country: "COD",
      prefix: "243",
      providers: [
        {
          provider: "VODACOM_MPESA_COD",
          displayName: "Vodacom M-Pesa",
          logo: "https://cdn.example.com/mpesa.png",
          currencies: [
            {
              currency: "CDF",
              operationTypes: {
                DEPOSIT: {
                  minTransactionLimit: "1000",
                  maxTransactionLimit: "2000000",
                  decimalsInAmount: "NONE",
                  status: "OPERATIONAL",
                  pinPrompt: "AUTOMATIC",
                  pinPromptInstructions: {
                    channels: [
                      {
                        type: "USSD",
                        displayName: { en: "Not getting the PIN prompt?" },
                        instructions: {
                          en: [
                            { text: "Dial *1122# on your phone" },
                            { text: "Choose 5 to approve" },
                          ],
                        },
                      },
                    ],
                  },
                },
              },
            },
          ],
        },
        {
          provider: "AIRTEL_COD",
          displayName: "Airtel Money",
          logo: "http://insecure.example.com/airtel.png",
          currencies: [
            {
              currency: "CDF",
              operationTypes: {
                DEPOSIT: {
                  minTransactionLimit: "500",
                  maxTransactionLimit: "50000",
                  decimalsInAmount: "TWO_PLACES",
                  status: "OPERATIONAL",
                  pinPrompt: "MANUAL",
                },
              },
            },
          ],
        },
        {
          provider: "ORANGE_COD",
          displayName: "Orange Money",
          currencies: [
            {
              currency: "USD",
              operationTypes: { DEPOSIT: { status: "OPERATIONAL" } },
            },
          ],
        },
      ],
    },
  ],
};

const fake = {
  activeConfiguration: mock.fn(() => Promise.resolve(conf)),
  availability: mock.fn(() =>
    Promise.resolve([
      {
        country: "COD",
        providers: [
          {
            provider: "AIRTEL_COD",
            operationTypes: [{ operationType: "DEPOSIT", status: "CLOSED" }],
          },
        ],
      },
    ]),
  ),
  predictProvider: mock.fn((phoneNumber) =>
    Promise.resolve({ provider: "VODACOM_MPESA_COD", phoneNumber }),
  ),
};
mock.method(pawapay, "platform", () => fake);
const fetchMock = mock.method(globalThis, "fetch", () =>
  Promise.resolve(
    new Response(PNG, { headers: { "content-type": "image/png" } }),
  ),
);

const market = { country: "CD", currency: "CDF" };

describe("subscription payment options", () => {
  beforeEach(() => {
    platform.clearCache();
    fake.activeConfiguration.mock.resetCalls();
    fetchMock.mock.resetCalls();
  });

  it("lists the providers that take the business's currency", async () => {
    const options = await platform.depositOptions(market);
    assert.equal(options.country, "COD");
    assert.equal(options.prefix, "243");
    assert.equal(options.decimals, 2);
    assert.deepEqual(
      options.providers.map((p) => p.provider),
      ["VODACOM_MPESA_COD", "AIRTEL_COD"],
    );
    assert.deepEqual(fake.activeConfiguration.mock.calls[0].arguments[0], {
      country: "COD",
      operationType: "DEPOSIT",
    });

    const [mpesa, airtel] = options.providers;
    assert.equal(mpesa.name, "Vodacom M-Pesa");
    assert.equal(mpesa.status, "OPERATIONAL");
    assert.equal(mpesa.wholeAmounts, true);
    assert.equal(mpesa.minAmount, "1000");
    assert.match(mpesa.logo, /^data:image\/png;base64,/);
    assert.equal("logoUrl" in mpesa, false);
    assert.deepEqual(mpesa.help, {
      title: "Not getting the PIN prompt?",
      steps: ["Dial *1122# on your phone", "Choose 5 to approve"],
    });
    // The live status wins; a non-HTTPS logo isn't fetched.
    assert.equal(airtel.status, "CLOSED");
    assert.equal(airtel.pinPrompt, "MANUAL");
    assert.equal(airtel.logo, null);
    assert.equal(airtel.help, null);
    assert.equal(fetchMock.mock.callCount(), 1);
  });

  it("caches the configuration and the logos", async () => {
    await platform.depositOptions(market);
    await platform.depositOptions(market);
    assert.equal(fake.activeConfiguration.mock.callCount(), 1);
    assert.equal(fetchMock.mock.callCount(), 1);
  });

  it("drops a logo that isn't an image", async () => {
    fetchMock.mock.mockImplementationOnce(() =>
      Promise.resolve(
        new Response("<html>", { headers: { "content-type": "text/html" } }),
      ),
    );
    const { providers } = await platform.depositOptions(market);
    assert.equal(providers[0].logo, null);
  });

  it("returns no providers for a country pawaPay doesn't serve", async () => {
    const options = await platform.depositOptions({
      country: "XX",
      currency: "USD",
    });
    assert.deepEqual(options.providers, []);
    assert.equal(fake.activeConfiguration.mock.callCount(), 0);
  });

  it("checks the provider and the amount before charging", async () => {
    const check = (provider, amountMinor) =>
      platform.checkDeposit({ ...market, provider, amountMinor });

    const ok = await check("VODACOM_MPESA_COD", 5000_00n);
    assert.equal(ok.provider, "VODACOM_MPESA_COD");
    await assert.rejects(check("ORANGE_COD", 5000_00n), {
      code: "PAYMENT_PROVIDER_UNAVAILABLE",
    });
    await assert.rejects(check("AIRTEL_COD", 5000_00n), {
      code: "PAYMENT_PROVIDER_CLOSED",
      statusCode: 409,
    });
    await assert.rejects(check("VODACOM_MPESA_COD", 999_00n), {
      code: "PAYMENT_AMOUNT_OUT_OF_RANGE",
    });
    await assert.rejects(check("VODACOM_MPESA_COD", 5000_50n), {
      code: "PAYMENT_AMOUNT_DECIMALS",
    });
  });

  it("predicts the provider only when it's one of the options", async () => {
    const hit = await platform.predictProvider({
      ...market,
      phoneNumber: "+243 970 000 000",
    });
    assert.deepEqual(hit, {
      phoneNumber: "243970000000",
      provider: "VODACOM_MPESA_COD",
    });

    fake.predictProvider.mock.mockImplementationOnce((phoneNumber) =>
      Promise.resolve({ provider: "MTN_MOMO_UGA", phoneNumber }),
    );
    const miss = await platform.predictProvider({
      ...market,
      phoneNumber: "+256700000000",
    });
    assert.equal(miss.provider, null);

    fake.predictProvider.mock.mockImplementationOnce(() =>
      Promise.reject(
        new pawapay.PawapayError("rejected", {
          code: "PAWAPAY_REQUEST_REJECTED",
        }),
      ),
    );
    const failed = await platform.predictProvider({
      ...market,
      phoneNumber: "+243970000000",
    });
    assert.deepEqual(failed, { phoneNumber: "243970000000", provider: null });
  });
});
