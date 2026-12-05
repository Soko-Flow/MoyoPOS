const { z } = require("zod");

exports.unsubscribe = z.object({
  params: z.object({ token: z.string().max(200) }),
});

exports.setConsent = z.object({
  body: z.object({ subscribed: z.boolean() }).strict(),
});
