const approvalService = require("../auth/services/approval.service");

async function approvalStep(admin, body, action, payload, summary, context) {
  if (body.approvalId) return null;
  const approval = await approvalService.requestApproval(
    { userId: admin.id, sessionId: admin.sessionId, action, payload, summary },
    context,
  );
  return { approvalRequired: true, approval };
}

const consume = (admin, approvalId, action, payload, context) => (tx) =>
  approvalService.consumeApproval(
    tx,
    {
      approvalId,
      userId: admin.id,
      sessionId: admin.sessionId,
      action,
      payload,
    },
    context,
  );

module.exports = { approvalStep, consume };
