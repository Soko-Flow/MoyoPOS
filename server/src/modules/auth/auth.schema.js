const { z } = require("zod");
const { text, email, password } = require("../../utils/validators");

exports.register = z.object({
  body: z
    .object({
      name: text(100),
      email,
      password,
    })
    .strict(),
});
