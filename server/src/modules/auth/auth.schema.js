const { z } = require("zod");
const {
  text,
  email,
  password,
  optionalText,
  idParams,
} = require("../../utils/validators");

const otpCode = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Enter the 6-digit code");

const device = z
  .object({
    id: z.string().uuid("Invalid device id"),
    name: text(100),
    platform: z.enum(["windows", "macos", "linux"]),
    appVersion: optionalText(30),
  })
  .strict();

const refreshToken = z.string().regex(/^[\w-]{43}$/, "Invalid refresh token");

exports.register = z.object({
  body: z.object({ name: text(100), email, password }).strict(),
});

exports.verifyEmail = z.object({
  body: z.object({ email, code: otpCode, device }).strict(),
});

exports.resendCode = z.object({
  body: z.object({ email }).strict(),
});

exports.login = z.object({
  body: z
    .object({
      email,
      password: z.string().min(1).max(128),
      device,
    })
    .strict(),
});

exports.forgotPassword = z.object({
  body: z.object({ email }).strict(),
});

exports.resetPassword = z.object({
  body: z.object({ email, code: otpCode, newPassword: password }).strict(),
});

exports.changePassword = z.object({
  body: z
    .object({
      currentPassword: z.string().min(1).max(128),
      newPassword: password,
    })
    .strict(),
});

exports.refresh = z.object({ body: z.object({ refreshToken }).strict() });
exports.logout = z.object({ body: z.object({ refreshToken }).strict() });
exports.sessionParams = idParams;

const codeVerifier = z
  .string()
  .regex(/^[A-Za-z0-9\-._~]{43,128}$/, "Invalid code verifier");

const loopbackRedirect = z
  .string()
  .regex(
    /^http:\/\/127\.0\.0\.1:\d{1,5}(\/[\w\-./]*)?$/,
    "Invalid redirect URI",
  );

exports.google = z.object({
  body: z
    .object({
      code: z.string().min(10).max(2048),
      codeVerifier,
      redirectUri: loopbackRedirect,
      device,
    })
    .strict(),
});
