const { createHash } = require("node:crypto");
const { getPrisma } = require("../../../lib/database");
const webauthn = require("../../../lib/webauthn");
const logger = require("../../../lib/logger").child({ module: "approvals" });
const { AppError, NotFoundError } = require("../../../errors");
const mfaService = require("./mfa.service");
const passkeyService = require("./passkey.service");
const { recordEvent } = require("../../security/security.service");
const config = require("../auth.config");

const PASSKEY = "PASSKEY";
const APP = "AUTHENTICATOR_APP";

const approvalInvalid = () =>
  new AppError("This approval has expired. Start again.", {
    statusCode: 400,
    code: "APPROVAL_INVALID",
  });

const approvalRequired = () =>
  new AppError("This action needs your approval", {
    statusCode: 403,
    code: "APPROVAL_REQUIRED",
  });

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    const keys = Object.keys(value)
      .filter((key) => value[key] !== undefined)
      .sort();
    return `{${keys
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

const hashPayload = (action, payload) =>
  createHash("sha256")
    .update(`${action}\n${canonicalJson(payload)}`)
    .digest("hex");

async function strongMethods(userId) {
  const [passkeys, app] = await Promise.all([
    getPrisma().passkey.count({ where: { userId } }),
    mfaService.isEnabled(userId, APP),
  ]);
  const methods = [];
  if (passkeys > 0) methods.push(PASSKEY);
  if (app) methods.push(APP);
  return methods;
}

const statusOf = (row, now = new Date()) => {
  if (row.consumedAt) return "USED";
  if (row.expiresAt <= now) return "EXPIRED";
  return row.approvedAt ? "APPROVED" : "PENDING";
};

const eventTarget = (id) => ({ type: "approval", id });

async function requestApproval(
  { userId, sessionId, action, payload, summary },
  context = {},
) {
  const methods = await strongMethods(userId);
  if (methods.length === 0) {
    throw new AppError("Add a passkey or an authenticator app to do this", {
      statusCode: 403,
      code: "STRONG_AUTH_REQUIRED",
    });
  }

  const expiresAt = new Date(Date.now() + config.approvalTtlSeconds * 1000);
  const { id } = await getPrisma().actionApproval.create({
    data: {
      userId,
      sessionId,
      action,
      payloadHash: hashPayload(action, payload),
      summary,
      expiresAt,
    },
    select: { id: true },
  });

  await recordEvent("txn_auth_requested", {
    userId,
    sessionId,
    context,
    target: eventTarget(id),
    metadata: { action },
  });
  return {
    id,
    action,
    summary,
    methods,
    status: "PENDING",
    expiresAt: expiresAt.toISOString(),
  };
}

const approvalSelect = {
  id: true,
  userId: true,
  sessionId: true,
  action: true,
  summary: true,
  challenge: true,
  expiresAt: true,
  approvedAt: true,
  consumedAt: true,
};

async function findOwn(user, approvalId) {
  const row = await getPrisma().actionApproval.findUnique({
    where: { id: approvalId },
    select: approvalSelect,
  });
  if (!row || row.userId !== user.id) {
    throw new NotFoundError("Approval not found");
  }
  return row;
}

async function findPending(user, approvalId) {
  const row = await findOwn(user, approvalId);
  if (row.sessionId !== user.sessionId || statusOf(row) !== "PENDING") {
    throw approvalInvalid();
  }
  return row;
}

async function getApproval(user, approvalId) {
  const row = await findOwn(user, approvalId);
  return {
    id: row.id,
    action: row.action,
    summary: row.summary,
    methods: await strongMethods(user.id),
    status: statusOf(row),
    expiresAt: row.expiresAt.toISOString(),
  };
}

async function passkeyOptions(user, approvalId) {
  const row = await findPending(user, approvalId);
  const options = await passkeyService.userAuthenticationOptions(user.id);
  await getPrisma().actionApproval.update({
    where: { id: row.id },
    data: { challenge: options.challenge },
  });
  return { options };
}

async function verify(userId, row, body) {
  if (body.method !== PASSKEY) {
    return await mfaService.verifyFactor(userId, body.method, body.code);
  }
  if (!row.challenge) throw webauthn.verificationFailed();
  const taken = await getPrisma().actionApproval.updateMany({
    where: { id: row.id, challenge: row.challenge },
    data: { challenge: null },
  });
  if (taken.count === 0) throw webauthn.verificationFailed();
  await passkeyService.verifyUserPasskey(userId, body.response, row.challenge);
}

async function approve(user, approvalId, body, context = {}) {
  const prisma = getPrisma();
  const row = await findPending(user, approvalId);
  const base = {
    userId: user.id,
    sessionId: user.sessionId,
    context,
    target: eventTarget(row.id),
  };
  const fail = (reason) =>
    recordEvent("txn_auth_fail", {
      ...base,
      metadata: { action: row.action, method: body.method, reason },
    });

  if (!(await strongMethods(user.id)).includes(body.method)) {
    await fail("METHOD_NOT_ALLOWED");
    throw new AppError("Use a passkey or your authenticator app", {
      statusCode: 400,
      code: "APPROVAL_METHOD_NOT_ALLOWED",
    });
  }

  const counted = await prisma.actionApproval.updateMany({
    where: {
      id: row.id,
      approvedAt: null,
      attempts: { lt: config.otpMaxAttempts },
    },
    data: { attempts: { increment: 1 } },
  });
  if (counted.count === 0) {
    await fail("LOCKED");
    throw approvalInvalid();
  }

  try {
    await verify(user.id, row, body);
  } catch (err) {
    if (err.statusCode === 400) await fail(err.code);
    throw err;
  }

  const approved = await prisma.actionApproval.updateMany({
    where: { id: row.id, approvedAt: null, consumedAt: null },
    data: { approvedAt: new Date(), approvedWith: body.method },
  });
  if (approved.count === 0) throw approvalInvalid();

  await recordEvent("txn_auth_approved", {
    ...base,
    metadata: { action: row.action, method: body.method },
  });
  logger.info({ userId: user.id, approvalId: row.id }, "Action approved");
  return {
    id: row.id,
    status: "APPROVED",
    expiresAt: row.expiresAt.toISOString(),
  };
}

async function consumeApproval(
  tx,
  { approvalId, userId, sessionId, action, payload },
  context = {},
) {
  const row = approvalId
    ? await tx.actionApproval.findUnique({
        where: { id: approvalId },
        select: {
          id: true,
          userId: true,
          sessionId: true,
          action: true,
          payloadHash: true,
        },
      })
    : null;
  if (
    !row ||
    row.userId !== userId ||
    row.sessionId !== sessionId ||
    row.action !== action
  ) {
    throw approvalRequired();
  }

  const event = { userId, sessionId, context, target: eventTarget(row.id) };
  if (row.payloadHash !== hashPayload(action, payload)) {
    await recordEvent("txn_auth_tamper", { ...event, metadata: { action } });
    throw approvalRequired();
  }

  const now = new Date();
  const used = await tx.actionApproval.updateMany({
    where: {
      id: row.id,
      approvedAt: { not: null },
      consumedAt: null,
      expiresAt: { gt: now },
    },
    data: { consumedAt: now },
  });
  if (used.count === 0) throw approvalRequired();

  await recordEvent("txn_auth_used", { ...event, metadata: { action } }, tx);
}

module.exports = {
  requestApproval,
  getApproval,
  passkeyOptions,
  approve,
  consumeApproval,
  hashPayload,
};
