const Sentry = require("@sentry/node");
const { getPrisma } = require("../../../lib/database");
const logger = require("../../../lib/logger").child({ module: "account" });
const { NotFoundError } = require("../../../errors");
const { enqueue } = require("../../../queues");
const JOB_NAMES = require("../../../queues/jobNames");
const { formatTime } = require("./session.service");
const { recordEvent } = require("../../security/security.service");
const { ensureNotLastAdmin } = require("../../admin/admin.roles");

async function queueDeletedEmail(user, by, now) {
  try {
    await enqueue(
      "email",
      JOB_NAMES.EMAIL.SEND,
      {
        template: "account-deleted",
        to: user.email,
        variables: { name: user.name, by, time: formatTime(now) },
      },
      { removeOnComplete: true, removeOnFail: true },
    );
  } catch (err) {
    logger.error({ err, userId: user.id }, "Could not queue account email");
    Sentry.captureException(err);
  }
}

async function deleteAccount(
  userId,
  { by = "SELF", actorUserId = null, reason, inTransaction } = {},
  context = {},
) {
  const now = new Date();

  const user = await getPrisma().$transaction(async (tx) => {
    const found = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true },
    });
    if (!found) throw new NotFoundError("User not found");

    await ensureNotLastAdmin(tx, userId);
    if (inTransaction) await inTransaction(tx);

    await recordEvent(
      "user_deleted",
      {
        userId,
        actorUserId,
        context,
        target: { type: "user", id: userId },
        metadata: { by, reason },
      },
      tx,
    );
    await tx.user.delete({ where: { id: userId } });
    return found;
  });

  logger.info({ userId, by, actorUserId }, "Account deleted");
  await queueDeletedEmail(user, by === "SELF" ? "self" : "admin", now);
  return { deleted: true };
}

module.exports = { deleteAccount };
