const { AppError } = require("../../../errors");

const lockUser = (tx, userId) =>
  tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;

async function ensureAnotherSignInMethod(
  tx,
  userId,
  { provider, passkeyId } = {},
) {
  const [user, passkeys, providers] = await Promise.all([
    tx.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    }),
    tx.passkey.count({
      where: { userId, ...(passkeyId && { id: { not: passkeyId } }) },
    }),
    tx.oAuthAccount.count({
      where: { userId, ...(provider && { provider: { not: provider } }) },
    }),
  ]);
  if (!user?.passwordHash && passkeys === 0 && providers === 0) {
    throw new AppError(
      "Add a password or passkey before removing your only sign-in method",
      { statusCode: 400, code: "LAST_SIGN_IN_METHOD" },
    );
  }
}

module.exports = { lockUser, ensureAnotherSignInMethod };
