const { generateKeyPairSync, randomBytes } = require("node:crypto");
const pawapay = require("../../../lib/pawapay");
const { getPrisma } = require("../../../lib/database");
const { AppError } = require("../../../errors");
const { recordEvent } = require("../../security/security.service");
const { writeAudit } = require("../../audit/audit.service");
const config = require("../config/payments.config");
const { seal } = require("../config/payments.crypto");
const clients = require("./clients.service");
const states = require("../config/payments.status");

const tokenInvalid = () =>
  new AppError("pawaPay refused this API token", {
    statusCode: 400,
    code: "PAWAPAY_TOKEN_INVALID",
  });
const paymentsPending = () =>
  new AppError("Some payments on this account are still in progress", {
    statusCode: 409,
    code: "PAYMENTS_PENDING",
  });

const pendingCount = (db, accountId) =>
  db.payment.count({
    where: { pawapayAccountId: accountId, status: { in: states.PENDING } },
  });

function summarize(configuration) {
  const countries = Array.isArray(configuration?.countries)
    ? configuration.countries
    : [];
  return countries.map((entry) => ({
    country: typeof entry?.country === "string" ? entry.country : null,
    providers: (Array.isArray(entry?.providers) ? entry.providers : [])
      .map((p) => p?.provider)
      .filter((p) => typeof p === "string"),
  }));
}

function toAccount(account) {
  if (!account) return null;
  return {
    id: account.id,
    environment: account.environment,
    status: account.status,
    tokenHint: account.tokenHint,
    signing: {
      keyId: account.signingKeyId,
      publicKey: account.publicKey,
      signRequests: account.signRequests,
    },
    callbackUrls: config.callbackUrls(account.id),
    countries: summarize(account.configuration),
    lastCheckedAt: account.lastCheckedAt,
    lastError: account.lastError,
    connectedAt: account.createdAt,
    updatedAt: account.updatedAt,
  };
}

async function probe(client) {
  try {
    return await client.activeConfiguration();
  } catch (err) {
    if (
      err instanceof pawapay.PawapayError &&
      err.code === "PAWAPAY_AUTH_FAILED"
    )
      throw tokenInvalid();
    throw err;
  }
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
        data: { environment, ...token, ...checked },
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

async function testAccount(companyId) {
  const prisma = getPrisma();
  const account = await prisma.pawapayAccount.findUnique({
    where: { companyId },
  });
  if (!account) throw clients.accountUnavailable();

  let result;
  try {
    result = {
      status: "ACTIVE",
      configuration: await probe(clients.forAccount(account)),
      lastError: null,
    };
  } catch (err) {
    if (err.code !== "PAWAPAY_TOKEN_INVALID") throw err;
    result = { status: "FAILING", lastError: err.message };
  }

  const saved = await prisma.pawapayAccount.update({
    where: { id: account.id },
    data: { ...result, lastCheckedAt: new Date() },
  });
  clients.forget(account.id);
  return toAccount(saved);
}

async function updateAccount(
  companyId,
  { signRequests },
  actorUserId,
  context,
) {
  const saved = await getPrisma().$transaction(async (tx) => {
    const account = await tx.pawapayAccount.findUnique({
      where: { companyId },
    });
    if (!account) throw clients.accountUnavailable();
    if (account.signRequests === signRequests) return account;

    const updated = await tx.pawapayAccount.update({
      where: { id: account.id },
      data: { signRequests },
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
  await recordEvent("payment_account_disconnected", {
    userId: actorUserId,
    context,
    target: { type: "payment_account", id: removed.id },
    metadata: { environment: removed.environment },
  });
}

module.exports = {
  getAccount,
  connectAccount,
  testAccount,
  updateAccount,
  disconnectAccount,
};
