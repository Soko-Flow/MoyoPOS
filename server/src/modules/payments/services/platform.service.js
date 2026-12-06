// Moyo's own pawaPay account (subscriptions): which mobile money providers a
// business can pay with, in its country and currency. pawaPay's configuration
// changes rarely, so it is cached per process.
const pawapay = require("../../../lib/pawapay");
const { AppError } = require("../../../errors");
const logger = require("../../../lib/logger").child({ module: "payments" });
const { ISO3, CURRENCY_DECIMALS } = require("../../../utils/countries");
const pawapayConf = require("../config/pawapay.configuration");

const CONF_CACHE_MS = 10 * 60_000;
const AVAILABILITY_CACHE_MS = 60_000;
const LOGO_CACHE_MS = 24 * 60 * 60_000;
const LOGO_RETRY_MS = 10 * 60_000;
const LOGO_MAX_BYTES = 200 * 1024;
const LOGO_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
]);
const HTTPS = /^https:\/\//;

const cache = new Map();
const logos = new Map();

async function cached(key, ttl, load) {
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expiresAt > now) return hit.value;
  const value = await load();
  cache.set(key, { expiresAt: now + ttl, value });
  return value;
}

function clearCache() {
  cache.clear();
  logos.clear();
}

const fail = (statusCode, code, message, details) =>
  new AppError(message, { statusCode, code, details });

// The desktop app only shows images from itself or data: URLs (its CSP), so
// provider logos are fetched here and sent inline. Kept a day; a failure is
// retried after 10 minutes, and meanwhile the client shows initials.
async function fetchLogo(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
  const type = res.headers.get("content-type")?.split(";")[0].trim();
  if (!res.ok || !LOGO_TYPES.has(type)) return null;
  const bytes = Buffer.from(await res.arrayBuffer());
  if (!bytes.length || bytes.length > LOGO_MAX_BYTES) return null;
  return `data:${type};base64,${bytes.toString("base64")}`;
}

async function logoFor(url) {
  if (!url) return null;
  const now = Date.now();
  const hit = logos.get(url);
  if (hit && hit.expiresAt > now) return await hit.value;
  const value = fetchLogo(url).catch((err) => {
    logger.warn({ err, url }, "pawaPay provider logo unavailable");
    return null;
  });
  logos.set(url, { expiresAt: now + LOGO_CACHE_MS, value });
  const data = await value;
  if (!data) logos.set(url, { expiresAt: now + LOGO_RETRY_MS, value });
  return data;
}

// pawaPay's help for a PIN prompt that doesn't show up (or must be opened by
// hand), in English: { title, steps }. Prefers the USSD channel.
function promptHelp(instructions) {
  const channels = Array.isArray(instructions?.channels)
    ? instructions.channels
    : [];
  const channel =
    channels.find((c) => c?.type === "USSD") ?? channels.find(Boolean);
  if (!channel) return null;
  const raw = channel.instructions?.en ?? [];
  const steps = (Array.isArray(raw) ? raw : [raw])
    .map((step) => (typeof step === "string" ? step : step?.text))
    .filter((text) => typeof text === "string" && text.trim())
    .map((text) => text.trim());
  if (!steps.length) return null;
  const title =
    typeof channel.displayName === "string"
      ? channel.displayName
      : channel.displayName?.en;
  return { title: title?.trim() || null, steps };
}

const configuration = (client, country) =>
  cached(`conf:${country}`, CONF_CACHE_MS, async () =>
    pawapayConf.normalizeConfiguration(
      await client.activeConfiguration({ country, operationType: "DEPOSIT" }),
    ),
  );

// Live status per provider. Best effort: without it the configured status is
// used.
async function liveStatus(client, country) {
  try {
    const countries = await cached(
      `availability:${country}`,
      AVAILABILITY_CACHE_MS,
      async () =>
        pawapayConf.normalizeAvailability(
          await client.availability({ country, operationType: "DEPOSIT" }),
        ),
    );
    const entry = countries.find((c) => c.country === country);
    return new Map(
      (entry?.providers ?? []).map((p) => [p.provider, p.operations.DEPOSIT]),
    );
  } catch (err) {
    logger.warn({ err, country }, "pawaPay availability unavailable");
    return new Map();
  }
}

// { country, prefix, currency, decimals, providers: [{ provider, name,
// logoUrl, status, minAmount, maxAmount, wholeAmounts, pinPrompt, help }] }
async function offered({ country, currency }) {
  const code = ISO3[country] ?? null;
  const decimals = CURRENCY_DECIMALS[currency] ?? 2;
  if (!code)
    return { country, prefix: null, currency, decimals, providers: [] };

  const client = pawapay.platform();
  const [conf, status] = await Promise.all([
    configuration(client, code),
    liveStatus(client, code),
  ]);
  const entry = conf?.countries.find((c) => c.country === code);

  const providers = (entry?.providers ?? []).flatMap((p) => {
    const op = p.currencies.find((c) => c.currency === currency)?.operations
      .DEPOSIT;
    if (!op) return [];
    return [
      {
        provider: p.provider,
        name: p.displayName ?? p.provider,
        logoUrl: HTTPS.test(p.logo ?? "") ? p.logo : null,
        status: status.get(p.provider) ?? op.status ?? "OPERATIONAL",
        minAmount: op.minAmount,
        maxAmount: op.maxAmount,
        wholeAmounts: op.decimalsInAmount === "NONE",
        pinPrompt: op.pinPrompt,
        help: promptHelp(op.pinPromptInstructions),
      },
    ];
  });

  return {
    country: code,
    prefix: entry?.prefix ?? null,
    currency,
    decimals,
    providers,
  };
}

// What the client shows: the same, with `logo` as a data: URL (or null).
async function depositOptions(market) {
  const options = await offered(market);
  const images = await Promise.all(
    options.providers.map((p) => logoFor(p.logoUrl)),
  );
  return {
    ...options,
    providers: options.providers.map(({ logoUrl: _url, ...p }, i) => ({
      ...p,
      logo: images[i],
    })),
  };
}

// Before charging: the provider must take deposits in this currency, be open,
// and accept the amount.
async function checkDeposit({ country, currency, provider, amountMinor }) {
  const { providers, decimals } = await offered({ country, currency });
  const option = providers.find((p) => p.provider === provider);
  if (!option)
    throw fail(
      400,
      "PAYMENT_PROVIDER_UNAVAILABLE",
      "This mobile money provider can't take this payment",
    );
  if (option.status === "CLOSED")
    throw fail(
      409,
      "PAYMENT_PROVIDER_CLOSED",
      `${option.name} isn't taking payments right now. Try another provider or try again later.`,
    );

  const problem = pawapayConf.checkAmount(
    {
      decimalsInAmount: option.wholeAmounts ? "NONE" : "TWO_PLACES",
      minAmount: option.minAmount,
      maxAmount: option.maxAmount,
    },
    amountMinor,
    decimals,
  );
  if (problem?.code === "PAYMENT_AMOUNT_DECIMALS")
    throw fail(
      400,
      problem.code,
      "This provider only accepts whole amounts in this currency",
    );
  if (problem)
    throw fail(
      400,
      problem.code,
      "The amount is outside this provider's limits",
      { min: problem.min, max: problem.max, currency },
    );
  return option;
}

// The provider pawaPay expects for a phone number, if it's one of this
// business's options: { phoneNumber, provider } (provider null otherwise).
async function predictProvider({ country, currency, phoneNumber }) {
  const msisdn = pawapay.normalizeMsisdn(phoneNumber);
  const { providers } = await offered({ country, currency });
  let predicted = null;
  try {
    predicted = await pawapay.platform().predictProvider(msisdn);
  } catch (err) {
    if (!(err instanceof pawapay.PawapayError)) throw err;
    logger.info({ code: err.code }, "pawaPay couldn't predict the provider");
  }
  const provider = providers.some((p) => p.provider === predicted?.provider)
    ? predicted.provider
    : null;
  return { phoneNumber: predicted?.phoneNumber ?? msisdn, provider };
}

module.exports = {
  depositOptions,
  checkDeposit,
  predictProvider,
  promptHelp,
  clearCache,
};
