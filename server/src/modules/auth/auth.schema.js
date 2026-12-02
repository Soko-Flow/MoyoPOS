const { z } = require("zod");
const { text, email, password } = require("../../utils/validators");

const otpCode = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Enter the 6-digit code");

exports.register = z.object({
  body: z.object({ name: text(100), email, password }).strict(),
});

exports.verifyEmail = z.object({
  body: z.object({ email, code: otpCode }).strict(),
});

exports.resendCode = z.object({
  body: z.object({ email }).strict(),
});
