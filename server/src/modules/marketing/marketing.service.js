const { getPrisma } = require("../../lib/database");
const { hashEmail, readUnsubscribeToken } = require("./marketing.tokens");

const WORDING = Object.freeze({
  SIGNUP:
    "Send me product news and offers from Moyo by email. I can unsubscribe at any time.",
  SETTINGS: "Product news and offers by email",
});

const DELIVERY_UPDATES = {
  Delivery: { status: "DELIVERED", from: ["SENT"] },
  Bounce: { status: "BOUNCED", from: ["SENT", "DELIVERED"] },
  Complaint: { status: "COMPLAINED", from: ["SENT", "DELIVERED"] },
};

const MAX_RECIPIENTS = 50;

function normalizeAddress(value) {
  if (typeof value !== "string") return null;
  const address = (/<([^<>]+)>\s*$/.exec(value)?.[1] ?? value)
    .trim()
    .toLowerCase();
  return address.includes("@") && address.length <= 254 ? address : null;
}

const recipients = (list) =>
  Array.isArray(list)
    ? [
        ...new Set(
          list.map((r) => normalizeAddress(r?.emailAddress)).filter(Boolean),
        ),
      ].slice(0, MAX_RECIPIENTS)
    : [];

async function trackDelivery(event, type) {
  const update = DELIVERY_UPDATES[type];
  const sesMessageId = event?.mail?.messageId;
  if (!update || typeof sesMessageId !== "string") return 0;
  if (type === "Bounce" && event.bounce?.bounceType !== "Permanent") return 0;
  if (
    type === "Complaint" &&
    event.complaint?.complaintFeedbackType === "not-spam"
  )
    return 0;
  const { count } = await getPrisma().marketingDelivery.updateMany({
    where: { sesMessageId, status: { in: update.from } },
    data: { status: update.status },
  });
  return count;
}

async function setConsent(
  db,
  { userId, email, subscribed, source },
  context = {},
) {
  const status = subscribed ? "SUBSCRIBED" : "UNSUBSCRIBED";
  const current = await db.marketingConsent.findUnique({
    where: { userId },
    select: { status: true },
  });
  if ((current?.status ?? "UNSUBSCRIBED") === status)
    return { changed: false, status };

  await db.marketingConsent.upsert({
    where: { userId },
    create: { userId, status, source },
    update: { status, source },
  });
  await db.marketingConsentEvent.create({
    data: {
      userId,
      emailHash: hashEmail(email),
      status,
      source,
      wording: subscribed ? (WORDING[source] ?? null) : null,
      ipAddress: context.ip ?? null,
      userAgent: context.userAgent ?? null,
    },
  });
  return { changed: true, status };
}

async function getConsent(userId) {
  const prisma = getPrisma();
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      email: true,
      marketingConsent: { select: { status: true, updatedAt: true } },
    },
  });
  const suppressed = await prisma.emailSuppression.findUnique({
    where: { emailHash: hashEmail(user.email) },
    select: { emailHash: true },
  });
  return {
    subscribed: user.marketingConsent?.status === "SUBSCRIBED",
    updatedAt: user.marketingConsent?.updatedAt ?? null,
    deliverable: !suppressed,
  };
}

async function updateConsent(userId, subscribed, context) {
  await getPrisma().$transaction(async (tx) => {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true },
    });
    await setConsent(
      tx,
      { userId, email: user.email, subscribed, source: "SETTINGS" },
      context,
    );
  });
  return await getConsent(userId);
}

async function unsubscribeWithToken(token, context) {
  const userId = readUnsubscribeToken(token);
  if (!userId) return false;
  await getPrisma().$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    if (!user) return;
    await setConsent(
      tx,
      {
        userId,
        email: user.email,
        subscribed: false,
        source: "UNSUBSCRIBE_LINK",
      },
      context,
    );
  });
  return true;
}

async function suppress(email, reason, detail) {
  const emailHash = hashEmail(email);
  await getPrisma().emailSuppression.upsert({
    where: { emailHash },
    create: {
      emailHash,
      reason,
      detail: typeof detail === "string" ? detail.slice(0, 100) : null,
    },
    update: {},
  });
}

async function isSuppressed(email) {
  const row = await getPrisma().emailSuppression.findUnique({
    where: { emailHash: hashEmail(email) },
    select: { emailHash: true },
  });
  return Boolean(row);
}

async function unsubscribeAddress(email, source) {
  await getPrisma().$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (user)
      await setConsent(tx, {
        userId: user.id,
        email,
        subscribed: false,
        source,
      });
  });
}

async function handleSesEvent(event) {
  const type = event?.eventType ?? event?.notificationType ?? "Unknown";
  const tracked = await trackDelivery(event, type);
  let suppressed = 0;

  if (type === "Bounce" && event.bounce?.bounceType === "Permanent") {
    const list = recipients(event.bounce.bouncedRecipients);
    for (const email of list)
      await suppress(email, "HARD_BOUNCE", event.bounce.bounceSubType);
    suppressed = list.length;
  } else if (
    type === "Complaint" &&
    event.complaint?.complaintFeedbackType !== "not-spam"
  ) {
    const list = recipients(event.complaint.complainedRecipients);
    for (const email of list) {
      await suppress(email, "COMPLAINT", event.complaint.complaintFeedbackType);
      await unsubscribeAddress(email, "COMPLAINT");
    }
    suppressed = list.length;
  }

  return { type, suppressed, tracked };
}

module.exports = {
  WORDING,
  setConsent,
  getConsent,
  updateConsent,
  unsubscribeWithToken,
  suppress,
  isSuppressed,
  handleSesEvent,
};
