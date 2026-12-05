const pawapay = require("../../../lib/pawapay");
const { AppError } = require("../../../errors");
const config = require("../config/payments.config");
const { open } = require("../config/payments.crypto");

const cache = new Map();

const aad = (companyId, purpose) => `pawapay:${companyId}:${purpose}`;

const accountUnavailable = () =>
  new AppError("This business has no connected pawaPay account", {
    statusCode: 409,
    code: "PAYMENT_ACCOUNT_UNAVAILABLE",
  });

function build(account) {
  return pawapay.createClient({
    environment: config.environmentName(account.environment),
    apiToken: open(account.apiTokenBox, aad(account.companyId, "token")),
    ...(account.signRequests && {
      signingKeyId: account.signingKeyId,
      signingPrivateKey: open(
        account.signingKeyBox,
        aad(account.companyId, "signing"),
      ),
    }),
  });
}

function forAccount(account) {
  const version = account.updatedAt.getTime();
  const cached = cache.get(account.id);
  if (cached?.version === version) return cached.client;

  const client = build(account);
  cache.set(account.id, { version, client });
  return client;
}

async function forPayment(db, payment) {
  if (payment.onPlatformAccount) {
    if (payment.environment !== config.platformEnvironment())
      throw new AppError(
        "This payment was made in another pawaPay environment",
        {
          statusCode: 409,
          code: "PAYMENT_ENVIRONMENT_CHANGED",
        },
      );
    return pawapay.platform();
  }
  const account = payment.pawapayAccountId
    ? await db.pawapayAccount.findUnique({
        where: { id: payment.pawapayAccountId },
      })
    : null;
  if (!account) throw accountUnavailable();
  return forAccount(account);
}

const forget = (accountId) => cache.delete(accountId);

module.exports = {
  aad,
  accountUnavailable,
  build,
  forAccount,
  forPayment,
  forget,
};
