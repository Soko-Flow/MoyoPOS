const { generateKeyPairSync, randomBytes } = require("node:crypto");
const pawapay = require("../../../lib/pawapay");
const { getPrisma } = require("../../../lib/database");
const logger = require("../../../lib/logger").child({ module: "payments" });
const { AppError } = require("../../../errors");
const { recordEvent } = require("../../security/security.service");
const { writeAudit } = require("../../audit/audit.service");
const config = require("../config/payments.config");
const { seal } = require("../config/payments.crypto");
const pawapayConf = require("../config/pawapay.configuration");
const clients = require("./clients.service");
const states = require("../config/payments.status");
const limits = require("../../subscriptions/services/limits.service");

const LIVE_CACHE_MS = 60_000;
const liveCache = new Map();

const tokenInvalid = () =>
  new AppError("pawaPay refused this API token", {
    statusCode: 400,
    code: "PAWAPAY_TOKEN_INVALID",
  });
const signatureRejected = (keyId) =>
  new AppError(
    `pawaPay refused Moyo's request signature. Add the public key in the pawaPay Dashboard under the key ID "${keyId}".`,
    { statusCode: 400, code: "PAWAPAY_SIGNATURE_REJECTED" },
  );
const paymentsPending = () =>
  new AppError("Some payments on this account are still in progress", {
    statusCode: 409,
    code: "PAYMENTS_PENDING",
  });
const FAILING_CODES = new Set([
  "PAWAPAY_TOKEN_INVALID",
  "PAWAPAY_SIGNATURE_REJECTED",
]);

const pendingCount = (db, accountId) =>
  db.payment.count({
    where: { pawapayAccountId: accountId, status: { in: states.PENDING } },
  });

function summarize(normalized) {
  return (normalized?.countries ?? []).map((country) => ({
    country: country.country,
    providers: country.providers.map((provider) => ({
      provider: provider.provider,
      displayName: provider.displayName,
      currencies: provider.currencies.map((c) => c.currency),
      operations: [
        ...new Set(
          provider.currencies.flatMap((c) => Object.keys(c.operations)),
        ),
      ],
    })),
  }));
}

function toAccount(account) {
  if (!account) return null;
  const normalized = pawapayConf.normalizeConfiguration(account.configuration);
  const callbackUrls = config.callbackUrls(account.id);
  return {
    id: account.id,
    environment: account.environment,
    status: account.status,
    pawapayCompanyName: normalized?.companyName ?? null,
    tokenHint: account.tokenHint,
    signing: {
      keyId: account.signingKeyId,
      publicKey: account.publicKey,
      signRequests: account.signRequests,
      signedRequestsOnly: normalized?.signature.signedRequestsOnly ?? null,
      signedCallbacks: normalized?.signature.signedCallbacks ?? null,
    },
    callbackUrls,
    setup: pawapayConf.setupSteps(account, normalized, callbackUrls),
    countries: summarize(normalized),
    lastCheckedAt: account.lastCheckedAt,
    lastError: account.lastError,
    connectedAt: account.createdAt,
    updatedAt: account.updatedAt,
  };
}

async function probe(client, keyId) {
  try {
    return await client.activeConfiguration();
  } catch (err) {
    if (
      err instanceof pawapay.PawapayError &&
      err.code === "PAWAPAY_AUTH_FAILED"
    ) {
      if (err.failureCode === "HTTP_SIGNATURE_ERROR")
        throw signatureRejected(keyId);
      throw tokenInvalid();
    }
    throw err;
  }
}

async function findAccount(companyId) {
  const account = await getPrisma().pawapayAccount.findUnique({
    where: { companyId },
  });
  if (!account) throw clients.accountUnavailable();
  return account;
}

async function getAccount(companyId) {
  const account = await getPrisma().pawapayAccount.findUnique({
    where: { companyId },
  });
  return toAccount(account);
}

async function connectAccount(
  companyId,
  { environment, apiToken },
  actorUserId,
  context,
) {
  await limits.ensureFeature(getPrisma(), companyId, "mobileMoneyIntegration");
  config.encryptionKey();
  const configuration = await probe(
    pawapay.createClient({
      environment: config.environmentName(environment),
      apiToken,
    }),
  );

  const saved = await getPrisma().$transaction(async (tx) => {
    const existing = await tx.pawapayAccount.findUnique({
      where: { companyId },
    });
    if (
      existing &&
      existing.environment !== environment &&
      (await pendingCount(tx, existing.id)) > 0
    )
      throw paymentsPending();

    const token = {
      apiTokenBox: seal(apiToken, clients.aad(companyId, "token")),
      tokenHint: `…${apiToken.slice(-4)}`,
    };
    const checked = {
      status: "ACTIVE",
      configuration,
      lastCheckedAt: new Date(),
      lastError: null,
      connectedById: actorUserId,
    };

    let account;
    if (existing) {
      account = await tx.pawapayAccount.update({
        where: { id: existing.id },
        data: { environment, ...token, ...checked, signRequests: false },
      });
    } else {
      const keys = generateKeyPairSync("ec", { namedCurve: "P-256" });
      account = await tx.pawapayAccount.create({
        data: {
          companyId,
          environment,
          ...token,
          ...checked,
          signingKeyId: `moyo-${randomBytes(6).toString("hex")}`,
          signingKeyBox: seal(
            keys.privateKey.export({ type: "pkcs8", format: "pem" }),
            clients.aad(companyId, "signing"),
          ),
          publicKey: keys.publicKey.export({ type: "spki", format: "pem" }),
        },
      });
    }

    await writeAudit(
      tx,
      {
        companyId,
        actorUserId,
        action: existing
          ? "payments.account_updated"
          : "payments.account_connected",
        targetId: account.id,
        changes: {
          environment: { from: existing?.environment ?? null, to: environment },
          apiToken: { from: existing?.tokenHint ?? null, to: token.tokenHint },
          ...(existing?.signRequests && {
            signRequests: { from: true, to: false },
          }),
        },
      },
      context,
    );
    return { account, replaced: Boolean(existing) };
  });

  clients.forget(saved.account.id);
  await recordEvent("payment_account_connected", {
    userId: actorUserId,
    context,
    target: { type: "payment_account", id: saved.account.id },
    metadata: { environment, replaced: saved.replaced },
  });
  return toAccount(saved.account);
}

async function refresh(account) {
  let result;
  try {
    result = {
      status: "ACTIVE",
      configuration: await probe(
        clients.forAccount(account),
        account.signingKeyId,
      ),
      lastError: null,
    };
  } catch (err) {
    if (!FAILING_CODES.has(err.code)) throw err;
    result = { status: "FAILING", lastError: err.message };
  }

  const saved = await getPrisma().pawapayAccount.update({
    where: { id: account.id },
    data: { ...result, lastCheckedAt: new Date() },
  });
  clients.forget(account.id);
  return saved;
}

async function testAccount(companyId) {
  return toAccount(await refresh(await findAccount(companyId)));
}

async function updateAccount(
  companyId,
  { signRequests },
  actorUserId,
  context,
) {
  const current = await findAccount(companyId);
  const configuration =
    signRequests && !current.signRequests
      ? await probe(
          clients.build({ ...current, signRequests: true }),
          current.signingKeyId,
        )
      : null;

  const saved = await getPrisma().$transaction(async (tx) => {
    const account = await tx.pawapayAccount.findUnique({
      where: { companyId },
    });
    if (!account) throw clients.accountUnavailable();
    if (account.signRequests === signRequests) return account;

    const updated = await tx.pawapayAccount.update({
      where: { id: account.id },
      data: {
        signRequests,
        ...(configuration && {
          configuration,
          status: "ACTIVE",
          lastError: null,
          lastCheckedAt: new Date(),
        }),
      },
    });
    await writeAudit(
      tx,
      {
        companyId,
        actorUserId,
        action: "payments.account_updated",
        targetId: account.id,
        changes: {
          signRequests: { from: account.signRequests, to: signRequests },
        },
      },
      context,
    );
    return updated;
  });
  clients.forget(saved.id);
  return toAccount(saved);
}

async function disconnectAccount(companyId, actorUserId, context) {
  const removed = await getPrisma().$transaction(async (tx) => {
    const account = await tx.pawapayAccount.findUnique({
      where: { companyId },
    });
    if (!account) throw clients.accountUnavailable();
    if ((await pendingCount(tx, account.id)) > 0) throw paymentsPending();

    await tx.pawapayAccount.delete({ where: { id: account.id } });
    await writeAudit(
      tx,
      {
        companyId,
        actorUserId,
        action: "payments.account_disconnected",
        targetId: account.id,
        changes: { environment: { from: account.environment, to: null } },
      },
      context,
    );
    return account;
  });

  clients.forget(removed.id);
  for (const key of liveCache.keys())
    if (key.startsWith(`${removed.id}:`)) liveCache.delete(key);
  await recordEvent("payment_account_disconnected", {
    userId: actorUserId,
    context,
    target: { type: "payment_account", id: removed.id },
    metadata: { environment: removed.environment },
  });
}

async function getConfiguration(companyId) {
  const account = await findAccount(companyId);
  return {
    ...pawapayConf.publicConfiguration(
      pawapayConf.normalizeConfiguration(account.configuration),
    ),
    checkedAt: account.lastCheckedAt,
  };
}

async function live(key, load) {
  const now = Date.now();
  const cached = liveCache.get(key);
  if (cached && cached.expiresAt > now) return cached.value;
  const value = { ...(await load()), fetchedAt: new Date(now) };
  liveCache.set(key, { expiresAt: now + LIVE_CACHE_MS, value });
  return value;
}

async function getWallets(companyId, { country } = {}) {
  const account = await findAccount(companyId);
  return await live(`${account.id}:wallets:${country ?? ""}`, async () => ({
    balances: pawapayConf.normalizeBalances(
      await clients.forAccount(account).walletBalances(country),
    ),
  }));
}

async function getAvailability(companyId, { country, operationType } = {}) {
  const account = await findAccount(companyId);
  const providers = pawapayConf.configuredProviders(
    pawapayConf.normalizeConfiguration(account.configuration),
  );
  return await live(
    `${account.id}:availability:${country ?? ""}:${operationType ?? ""}`,
    async () => ({
      countries: pawapayConf.normalizeAvailability(
        await clients
          .forAccount(account)
          .availability({ country, operationType }),
        { providers },
      ),
    }),
  );
}

async function refreshAccounts({ batch = 50 } = {}) {
  const prisma = getPrisma();
  let cursor;
  let refreshed = 0;
  let failing = 0;
  let errors = 0;
  for (;;) {
    const accounts = await prisma.pawapayAccount.findMany({
      orderBy: { id: "asc" },
      take: batch,
      ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    });
    if (!accounts.length) break;
    for (const account of accounts) {
      try {
        const saved = await refresh(account);
        if (saved.status === "FAILING") failing += 1;
        else refreshed += 1;
      } catch (err) {
        errors += 1;
        logger.warn(
          { err, accountId: account.id },
          "Could not refresh a pawaPay account",
        );
      }
    }
    cursor = accounts.at(-1).id;
  }
  return { refreshed, failing, errors };
}

module.exports = {
  getAccount,
  connectAccount,
  testAccount,
  updateAccount,
  disconnectAccount,
  getConfiguration,
  getWallets,
  getAvailability,
  refreshAccounts,
};
