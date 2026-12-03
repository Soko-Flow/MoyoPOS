const {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} = require("@simplewebauthn/server");
const env = require("../config/env");
const { AppError } = require("../errors");
const logger = require("./logger").child({ module: "webauthn" });

const timeout = env.PASSKEY_CHALLENGE_TTL_SECONDS * 1000;

const registrationFailed = () =>
  new AppError("We couldn't add this passkey. Please try again.", {
    statusCode: 400,
    code: "PASSKEY_REGISTRATION_FAILED",
  });

const authenticationFailed = () =>
  new AppError("Passkey sign-in failed. Please try again.", {
    statusCode: 401,
    code: "PASSKEY_AUTH_FAILED",
  });

const verificationFailed = () =>
  new AppError("We couldn't check this passkey. Please try again.", {
    statusCode: 400,
    code: "PASSKEY_VERIFICATION_FAILED",
  });

function relyingParty() {
  if (!env.PASSKEY_RP_ID || env.PASSKEY_ORIGINS.length === 0) {
    throw new AppError("Passkeys are not configured", {
      statusCode: 503,
      code: "PASSKEYS_NOT_CONFIGURED",
    });
  }
  return { rpID: env.PASSKEY_RP_ID, origins: env.PASSKEY_ORIGINS };
}

async function registrationOptions({ email, name, webauthnUserId, exclude }) {
  const { rpID } = relyingParty();
  return await generateRegistrationOptions({
    rpName: env.PASSKEY_RP_NAME,
    rpID,
    userName: email,
    userDisplayName: name,
    userID: new Uint8Array(Buffer.from(webauthnUserId, "base64url")),
    timeout,
    attestationType: "none",
    excludeCredentials: exclude.map(({ credentialId, transports }) => ({
      id: credentialId,
      transports,
    })),
    authenticatorSelection: {
      residentKey: "required",
      userVerification: "required",
    },
  });
}

async function verifyRegistration(response, expectedChallenge) {
  const { rpID, origins } = relyingParty();
  let result;
  try {
    result = await verifyRegistrationResponse({
      response,
      expectedChallenge,
      expectedOrigin: origins,
      expectedRPID: rpID,
      requireUserVerification: true,
    });
  } catch (err) {
    logger.warn({ reason: err.message }, "Passkey registration rejected");
    throw registrationFailed();
  }
  if (!result.verified) throw registrationFailed();

  const { credential, credentialDeviceType, credentialBackedUp, aaguid } =
    result.registrationInfo;
  return {
    credentialId: credential.id,
    publicKey: credential.publicKey,
    counter: credential.counter,
    transports: credential.transports ?? [],
    deviceType: credentialDeviceType,
    backedUp: credentialBackedUp,
    aaguid: aaguid ?? null,
  };
}

async function authenticationOptions({ allow } = {}) {
  const { rpID } = relyingParty();
  return await generateAuthenticationOptions({
    rpID,
    timeout,
    userVerification: "required",
    ...(allow && {
      allowCredentials: allow.map(({ credentialId, transports }) => ({
        id: credentialId,
        transports,
      })),
    }),
  });
}

async function verifyAuthentication(response, expectedChallenge, passkey) {
  const { rpID, origins } = relyingParty();
  let result;
  try {
    result = await verifyAuthenticationResponse({
      response,
      expectedChallenge,
      expectedOrigin: origins,
      expectedRPID: rpID,
      credential: {
        id: passkey.credentialId,
        publicKey: new Uint8Array(passkey.publicKey),
        counter: Number(passkey.counter),
        transports: passkey.transports,
      },
      requireUserVerification: true,
    });
  } catch (err) {
    logger.warn({ reason: err.message }, "Passkey assertion rejected");
    throw authenticationFailed();
  }
  if (!result.verified) throw authenticationFailed();

  return {
    newCounter: result.authenticationInfo.newCounter,
    backedUp: result.authenticationInfo.credentialBackedUp,
  };
}

module.exports = {
  registrationOptions,
  verifyRegistration,
  authenticationOptions,
  verifyAuthentication,
  registrationFailed,
  authenticationFailed,
  verificationFailed,
};
