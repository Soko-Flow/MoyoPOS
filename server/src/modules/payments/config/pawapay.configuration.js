const OPERATIONS = Object.freeze(["DEPOSIT", "PAYOUT", "REFUND"]);
const CALLBACK_KINDS = Object.freeze({
  DEPOSIT: "deposits",
  PAYOUT: "payouts",
  REFUND: "refunds",
});

const text = (value) =>
  typeof value === "string" && value.trim() ? value.trim() : null;
const list = (value) => (Array.isArray(value) ? value : []);
const object = (value) =>
  value && typeof value === "object" && !Array.isArray(value) ? value : {};
const limit = (value) =>
  typeof value === "number" && Number.isFinite(value)
    ? String(value)
    : text(value);

function operationEntries(operationTypes) {
  if (Array.isArray(operationTypes))
    return operationTypes.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      if (typeof item.operationType === "string")
        return [[item.operationType, item]];
      return Object.entries(item);
    });
  return Object.entries(object(operationTypes));
}

function toOperation(raw) {
  const op = object(raw);
  return {
    status: text(op.status),
    minAmount: limit(op.minTransactionLimit ?? op.minAmount),
    maxAmount: limit(op.maxTransactionLimit ?? op.maxAmount),
    decimalsInAmount: text(op.decimalsInAmount),
    authType: text(op.authType),
    pinPrompt: text(op.pinPrompt),
    pinPromptInstructions: op.pinPromptInstructions ?? null,
    callbackUrl: text(op.callbackUrl),
  };
}

function localized(value) {
  if (typeof value === "string") return { en: value };
  const names = object(value);
  const result = {};
  for (const [lang, name] of Object.entries(names))
    if (text(name)) result[lang] = text(name);
  return Object.keys(result).length ? result : null;
}

function normalizeConfiguration(raw) {
  if (!raw || typeof raw !== "object") return null;
  const signature = object(raw.signatureConfiguration);
  return {
    companyName: text(raw.companyName),
    signature: {
      signedRequestsOnly: signature.signedRequestsOnly === true,
      signedCallbacks: signature.signedCallbacks === true,
    },
    countries: list(raw.countries)
      .map((country) => ({
        country: text(country?.country),
        displayName: localized(country?.displayName),
        prefix: text(country?.prefix),
        flag: text(country?.flag),
        providers: list(country?.providers)
          .map((provider) => ({
            provider: text(provider?.provider),
            displayName: text(provider?.displayName),
            logo: text(provider?.logo),
            nameDisplayedToCustomer: text(provider?.nameDisplayedToCustomer),
            currencies: list(provider?.currencies)
              .map((currency) => ({
                currency: text(currency?.currency),
                operations: Object.fromEntries(
                  operationEntries(currency?.operationTypes)
                    .filter(([name]) => OPERATIONS.includes(name))
                    .sort(
                      ([a], [b]) =>
                        OPERATIONS.indexOf(a) - OPERATIONS.indexOf(b),
                    )
                    .map(([name, op]) => [name, toOperation(op)]),
                ),
              }))
              .filter((currency) => currency.currency),
          }))
          .filter((provider) => provider.provider),
      }))
      .filter((country) => country.country),
  };
}

function publicConfiguration(normalized) {
  if (!normalized) return null;
  return {
    companyName: normalized.companyName,
    countries: normalized.countries.map((country) => ({
      ...country,
      providers: country.providers.map((provider) => ({
        ...provider,
        currencies: provider.currencies.map((currency) => ({
          currency: currency.currency,
          operations: Object.fromEntries(
            Object.entries(currency.operations).map(
              ([name, { callbackUrl: _hidden, ...op }]) => [name, op],
            ),
          ),
        })),
      })),
    })),
  };
}

function findOperation(normalized, { provider, currency, operation }) {
  for (const country of normalized?.countries ?? [])
    for (const p of country.providers)
      if (p.provider === provider)
        for (const c of p.currencies)
          if (c.currency === currency) return c.operations[operation] ?? null;
  return null;
}

function providerCountry(normalized, provider) {
  return (
    normalized?.countries.find((country) =>
      country.providers.some((p) => p.provider === provider),
    )?.country ?? null
  );
}

function toMinor(value, decimals) {
  const parts = /^(\d+)(?:\.(\d+))?$/.exec(String(value ?? "").trim());
  if (!parts) return null;
  const fraction = (parts[2] ?? "").padEnd(decimals, "0").slice(0, decimals);
  return BigInt(parts[1]) * 10n ** BigInt(decimals) + BigInt(fraction || "0");
}

function checkAmount(op, amountMinor, decimals) {
  if (!op) return null;
  const amount = BigInt(amountMinor);
  if (op.decimalsInAmount === "NONE" && amount % 10n ** BigInt(decimals) !== 0n)
    return { code: "PAYMENT_AMOUNT_DECIMALS" };
  const min = op.minAmount === null ? null : toMinor(op.minAmount, decimals);
  const max = op.maxAmount === null ? null : toMinor(op.maxAmount, decimals);
  if ((min !== null && amount < min) || (max !== null && amount > max))
    return {
      code: "PAYMENT_AMOUNT_OUT_OF_RANGE",
      min: min === null ? null : Number(min),
      max: max === null ? null : Number(max),
    };
  return null;
}

function setupSteps(account, normalized, expectedUrls) {
  const step = (key, status, message) => ({ key, status, message });
  const steps = [
    account.status === "ACTIVE"
      ? step("apiToken", "DONE", "pawaPay accepts the API token.")
      : step(
          "apiToken",
          "TODO",
          account.lastError ??
            "pawaPay refused the API token. Connect again with a new token.",
        ),
    account.signRequests && account.status === "ACTIVE"
      ? step(
          "requestSigning",
          "DONE",
          "pawaPay accepts Moyo's signed requests.",
        )
      : step(
          "requestSigning",
          "TODO",
          `Add the public key in the pawaPay Dashboard (Developers → API security) under the key ID "${account.signingKeyId}", then turn on request signing in Moyo.`,
        ),
  ];
  if (!normalized) return { ready: false, steps };

  steps.push(
    normalized.signature.signedRequestsOnly
      ? step(
          "signedRequestsOnly",
          "DONE",
          "pawaPay only accepts signed requests.",
        )
      : step(
          "signedRequestsOnly",
          "TODO",
          'Turn on "Only accept signed requests" in the pawaPay Dashboard, after request signing works.',
        ),
    normalized.signature.signedCallbacks
      ? step("signedCallbacks", "DONE", "pawaPay signs its callbacks.")
      : step(
          "signedCallbacks",
          "TODO",
          'Turn on "Sign all callbacks" in the pawaPay Dashboard. Moyo refuses unsigned callbacks.',
        ),
  );

  for (const operation of OPERATIONS) {
    const kind = CALLBACK_KINDS[operation];
    const expected = expectedUrls?.[kind] ?? null;
    const configured = new Set();
    let used = false;
    for (const country of normalized.countries)
      for (const provider of country.providers)
        for (const currency of provider.currencies) {
          const op = currency.operations[operation];
          if (!op) continue;
          used = true;
          configured.add(op.callbackUrl);
        }

    const key = `${kind}Callback`;
    if (!used) {
      steps.push(
        step(key, "NOT_USED", `${operation} isn't enabled on this account.`),
      );
    } else if (expected && configured.size === 1 && configured.has(expected)) {
      steps.push(step(key, "DONE", `pawaPay sends ${kind} callbacks to Moyo.`));
    } else {
      steps.push({
        ...step(
          key,
          "TODO",
          expected
            ? `Set the ${kind} callback URL in the pawaPay Dashboard to ${expected}.`
            : "Moyo's public URL isn't configured, so callbacks can't reach it.",
        ),
        configured: [...configured].filter(Boolean),
      });
    }
  }

  return { ready: steps.every((s) => s.status !== "TODO"), steps };
}

function normalizeAvailability(raw, { providers } = {}) {
  return list(raw)
    .map((country) => ({
      country: text(country?.country),
      providers: list(country?.providers)
        .map((provider) => ({
          provider: text(provider?.provider),
          operations: Object.fromEntries(
            operationEntries(provider?.operationTypes)
              .map(([name, op]) => [
                text(op?.operationType) ?? name,
                text(op?.status),
              ])
              .filter(([name, status]) => OPERATIONS.includes(name) && status),
          ),
        }))
        .filter(
          (provider) =>
            provider.provider &&
            (!providers || providers.has(provider.provider)),
        ),
    }))
    .filter((country) => country.country && country.providers.length);
}

function configuredProviders(normalized) {
  if (!normalized) return null;
  return new Set(
    normalized.countries.flatMap((country) =>
      country.providers.map((provider) => provider.provider),
    ),
  );
}

function normalizeBalances(raw) {
  return list(raw?.balances)
    .map((wallet) => ({
      country: text(wallet?.country),
      currency: text(wallet?.currency),
      balance: limit(wallet?.balance),
      provider: text(wallet?.provider),
    }))
    .filter((wallet) => wallet.country && wallet.currency);
}

module.exports = {
  OPERATIONS,
  normalizeConfiguration,
  publicConfiguration,
  findOperation,
  providerCountry,
  toMinor,
  checkAmount,
  setupSteps,
  normalizeAvailability,
  configuredProviders,
  normalizeBalances,
};
