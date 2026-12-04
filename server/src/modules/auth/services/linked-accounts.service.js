const { getPrisma } = require("../../../lib/database");
const google = require("../../../lib/google");
const { isUniqueViolation } = require("../../../lib/prismaErrors");
const logger = require("../../../lib/logger").child({
  module: "linked-accounts",
});
const { AppError, NotFoundError } = require("../../../errors");
const { recordEvent } = require("../../security/security.service");
const {
  lockUser,
  ensureAnotherSignInMethod,
} = require("../utils/signInMethods");

const GOOGLE = "GOOGLE";

const conflict = (code, message) =>
  new AppError(message, { statusCode: 409, code });

async function listLinkedAccounts(userId) {
  const rows = await getPrisma().oAuthAccount.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
    select: { provider: true, createdAt: true },
  });
  return rows.map((row) => ({
    provider: row.provider,
    connectedAt: row.createdAt,
  }));
}

async function linkGoogle(
  userId,
  { code, codeVerifier, redirectUri },
  context,
) {
  const profile = await google.exchangeCode({
    code,
    codeVerifier,
    redirectUri,
  });
  const prisma = getPrisma();

  const owner = await prisma.oAuthAccount.findUnique({
    where: {
      provider_providerAccountId: {
        provider: GOOGLE,
        providerAccountId: profile.sub,
      },
    },
    select: { userId: true },
  });
  if (owner?.userId === userId) {
    throw conflict(
      "OAUTH_ALREADY_LINKED",
      "This Google account is already linked",
    );
  }
  if (owner) {
    throw conflict(
      "OAUTH_ACCOUNT_IN_USE",
      "This Google account is linked to another Moyo account",
    );
  }

  let row;
  try {
    row = await prisma.$transaction(async (tx) => {
      await lockUser(tx, userId);
      const existing = await tx.oAuthAccount.findFirst({
        where: { userId, provider: GOOGLE },
        select: { id: true },
      });
      if (existing) {
        throw conflict(
          "OAUTH_PROVIDER_LINKED",
          "A Google account is already linked. Unlink it first",
        );
      }
      return await tx.oAuthAccount.create({
        data: { userId, provider: GOOGLE, providerAccountId: profile.sub },
        select: { provider: true, createdAt: true },
      });
    });
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    throw conflict(
      "OAUTH_ACCOUNT_IN_USE",
      "This Google account is linked to another Moyo account",
    );
  }

  await recordEvent("authn_oauth_linked", {
    userId,
    context,
    metadata: { provider: GOOGLE },
  });
  logger.info({ userId, provider: GOOGLE }, "Social account linked");
  return { provider: row.provider, connectedAt: row.createdAt };
}

async function unlinkAccount(userId, provider, context) {
  const prisma = getPrisma();

  await prisma.$transaction(async (tx) => {
    await lockUser(tx, userId);
    const linked = await tx.oAuthAccount.findMany({
      where: { userId, provider },
      select: { id: true },
    });
    if (linked.length === 0) throw new NotFoundError("Account not linked");
    await ensureAnotherSignInMethod(tx, userId, { provider });
    await tx.oAuthAccount.deleteMany({ where: { userId, provider } });
  });

  await recordEvent("authn_oauth_unlinked", {
    userId,
    context,
    metadata: { provider },
  });
  logger.info({ userId, provider }, "Social account unlinked");
}

module.exports = { listLinkedAccounts, linkGoogle, unlinkAccount };
