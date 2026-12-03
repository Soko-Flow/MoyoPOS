const { getPrisma } = require("../../../lib/database");
const google = require("../../../lib/google");
const { isUniqueViolation } = require("../../../lib/prismaErrors");
const logger = require("../../../lib/logger").child({ module: "google-auth" });
const { AppError } = require("../../../errors");

const PROVIDER = "GOOGLE";
const userSelect = { id: true, name: true, email: true, status: true };

async function findOrCreateUser({ sub, email, name }) {
  const prisma = getPrisma();
  const now = new Date();

  return await prisma.$transaction(async (tx) => {
    const linked = await tx.oAuthAccount.findUnique({
      where: {
        provider_providerAccountId: {
          provider: PROVIDER,
          providerAccountId: sub,
        },
      },
      select: { user: { select: userSelect } },
    });
    if (linked) return { user: linked.user, isNewUser: false, linked: false };

    const existing = await tx.user.findUnique({
      where: { email },
      select: userSelect,
    });

    let user;
    if (!existing) {
      user = await tx.user.create({
        data: {
          name: name ?? email.split("@")[0],
          email,
          status: "ACTIVE",
          emailVerifiedAt: now,
        },
        select: userSelect,
      });
    } else if (existing.status === "PENDING_EMAIL") {
      user = await tx.user.update({
        where: { id: existing.id },
        data: { status: "ACTIVE", emailVerifiedAt: now, passwordHash: null },
        select: userSelect,
      });
      await tx.emailChallenge.deleteMany({
        where: { userId: existing.id, purpose: "EMAIL_VERIFICATION" },
      });
    } else {
      user = existing;
    }

    await tx.oAuthAccount.create({
      data: { userId: user.id, provider: PROVIDER, providerAccountId: sub },
    });

    return { user, isNewUser: !existing, linked: Boolean(existing) };
  });
}

async function signInWithGoogle({ code, codeVerifier, redirectUri }) {
  const profile = await google.exchangeCode({
    code,
    codeVerifier,
    redirectUri,
  });

  let result;
  try {
    result = await findOrCreateUser(profile);
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    result = await findOrCreateUser(profile);
  }

  if (result.user.status !== "ACTIVE") {
    throw new AppError("This account is suspended", {
      statusCode: 403,
      code: "ACCOUNT_SUSPENDED",
    });
  }

  logger.info(
    {
      userId: result.user.id,
      isNewUser: result.isNewUser,
      linked: result.linked,
    },
    "Google sign-in",
  );
  return result;
}

module.exports = { signInWithGoogle, findOrCreateUser };
