const { z } = require("zod");
const {
  text,
  email,
  password,
  optionalText,
  idParams,
  pagination,
} = require("../../utils/validators");

const otpCode = z
  .string()
  .trim()
  .regex(/^\d{6}$/, "Enter the 6-digit code");

const device = z
  .object({
    id: z.string().uuid("Invalid device id"),
    name: text(100),
    // "web": the staff pages on the website (moyopos.com).
    platform: z.enum(["windows", "macos", "linux", "web"]),
    appVersion: optionalText(30),
  })
  .strict();

const refreshToken = z.string().regex(/^[\w-]{43}$/, "Invalid refresh token");

exports.register = z.object({
  body: z
    .object({
      name: text(100),
      email,
      password,
      marketingOptIn: z.boolean().default(false),
    })
    .strict(),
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

const base64url = (max) =>
  z
    .string()
    .min(1)
    .max(max)
    .regex(/^[A-Za-z0-9_-]+$/, "Invalid base64url value");

const credentialFields = {
  id: base64url(1400),
  rawId: base64url(1400),
  type: z.literal("public-key"),
  clientExtensionResults: z.record(z.string(), z.unknown()),
  authenticatorAttachment: z.enum(["platform", "cross-platform"]).optional(),
};

const registrationResponse = z.looseObject({
  ...credentialFields,
  response: z.looseObject({
    clientDataJSON: base64url(4096),
    attestationObject: base64url(65536),
    transports: z.array(z.string().max(32)).max(10).optional(),
  }),
});

const authenticationResponse = z.looseObject({
  ...credentialFields,
  response: z.looseObject({
    clientDataJSON: base64url(4096),
    authenticatorData: base64url(4096),
    signature: base64url(2048),
    userHandle: base64url(128).nullish(),
  }),
});

exports.passkeyRegisterVerify = z.object({
  body: z
    .object({
      challengeId: z.string().uuid(),
      response: registrationResponse,
      name: optionalText(60),
    })
    .strict(),
});

exports.passkeyLoginVerify = z.object({
  body: z
    .object({
      challengeId: z.string().uuid(),
      response: authenticationResponse,
      device,
    })
    .strict(),
});

exports.passkeyParams = idParams;

const mfaToken = z.string().regex(/^[\w-]{43}$/, "Invalid sign-in token");
const mfaMethod = z.enum(["AUTHENTICATOR_APP", "EMAIL_OTP", "RECOVERY_CODE"]);
const mfaCode = z.string().trim().min(6).max(20);

exports.mfaChallengeEmail = z.object({
  body: z.object({ mfaToken }).strict(),
});

exports.mfaVerify = z.object({
  body: z
    .object({ mfaToken, method: mfaMethod, code: mfaCode, device })
    .strict(),
});

exports.mfaEnable = z.object({
  body: z.object({ code: otpCode }).strict(),
});

exports.mfaProof = z.object({
  body: z.object({ method: mfaMethod, code: mfaCode }).strict(),
});

const passkeyProof = z
  .object({
    method: z.literal("PASSKEY"),
    challengeId: z.string().uuid(),
    response: authenticationResponse,
  })
  .strict();

exports.reauth = z.object({
  body: z.discriminatedUnion("method", [
    z
      .object({
        method: z.literal("PASSWORD"),
        password: z.string().min(1).max(128),
      })
      .strict(),
    passkeyProof,
    z.object({ method: mfaMethod, code: mfaCode }).strict(),
  ]),
});

exports.activity = z.object({ query: z.object(pagination) });

exports.updateMe = z.object({
  body: z.object({ name: text(100) }).strict(),
});

exports.linkGoogle = z.object({
  body: z
    .object({
      code: z.string().min(10).max(2048),
      codeVerifier,
      redirectUri: loopbackRedirect,
    })
    .strict(),
});

exports.linkedAccountParams = z.object({
  params: z.object({ provider: z.enum(["GOOGLE"]) }),
});

exports.deleteAccount = z.object({
  body: z
    .object({
      confirm: z.literal("DELETE", {
        error: 'Type "DELETE" to confirm',
      }),
    })
    .strict(),
});

exports.approvalParams = idParams;

exports.approve = idParams.extend({
  body: z.discriminatedUnion("method", [
    passkeyProof.omit({ challengeId: true }),
    z
      .object({ method: z.literal("AUTHENTICATOR_APP"), code: otpCode })
      .strict(),
  ]),
});
