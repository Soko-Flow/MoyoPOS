const { z } = require("zod");

exports.register = z.object({
  body: z
    .object({
      name: z.string().trim().min(1).max(100),
      email: z.string().trim().email().max(254),
      password: z.string().min(12).max(128),
    })
    .strict(),
});
