const pawapay = require("../../../lib/pawapay");
const logger = require("../../../lib/logger").child({ module: "payments" });
const { BadRequestError, ForbiddenError } = require("../../../errors");
const { ok } = require("../../../utils/response");
const clientContext = require("../../../utils/clientContext");
const { recordEvent } = require("../../security/security.service");
const config = require("../config/payments.config");
const payments = require("../services/payments.service");

exports.pawapayCallback = async (req, res) => {
  if (
    !Buffer.isBuffer(req.rawBody) ||
    !req.body ||
    typeof req.body !== "object"
  )
    throw new BadRequestError("Invalid callback");

  const result = await payments.handleCallback(
    {
      scope: req.valid.params.scope,
      kind: config.CALLBACK_KINDS[req.valid.params.kind],
      body: req.body,
    },
    (client) =>
      pawapay.verifyCallback(
        {
          method: req.method,
          authority: config.callbackAuthority(req),
          path: req.originalUrl.split("?")[0],
          headers: req.headers,
          body: req.rawBody,
        },
        { client },
      ),
  );

  if (result.outcome === "rejected") {
    await recordEvent("payment_callback_rejected", {
      context: clientContext(req),
      target: { type: "payment", id: result.id },
      metadata: { reason: result.reason },
    });
    throw new ForbiddenError("Invalid callback signature");
  }

  logger.info(
    { paymentId: result.id, outcome: result.outcome },
    "pawaPay callback",
  );
  return ok(res, { received: true });
};
