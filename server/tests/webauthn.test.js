require("./helpers/setup");
process.env.PASSKEY_RP_ID = "localhost";
process.env.PASSKEY_ORIGINS = "http://localhost:3000";

const { randomBytes } = require("node:crypto");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const webauthn = require("../src/lib/webauthn");

const forged = (response) => ({
  id: "AAAA",
  rawId: "AAAA",
  type: "public-key",
  clientExtensionResults: {},
  response,
});

describe("webauthn wrapper", () => {
  it("builds discoverable registration options", async () => {
    const webauthnUserId = randomBytes(32).toString("base64url");
    const options = await webauthn.registrationOptions({
      email: "a@test.marketflows.com",
      name: "Test User",
      webauthnUserId,
      exclude: [{ credentialId: "AAAA", transports: ["internal"] }],
    });

    assert.equal(options.rp.id, "localhost");
    assert.equal(options.user.id, webauthnUserId);
    assert.equal(options.user.name, "a@test.marketflows.com");
    assert.equal(options.authenticatorSelection.residentKey, "required");
    assert.equal(options.authenticatorSelection.userVerification, "required");
    assert.deepEqual(
      options.excludeCredentials.map((c) => c.id),
      ["AAAA"],
    );
    assert.match(options.challenge, /^[\w-]+$/);
  });

  it("builds usernameless sign-in options", async () => {
    const options = await webauthn.authenticationOptions();

    assert.equal(options.rpId, "localhost");
    assert.equal(options.userVerification, "required");
    assert.ok(!options.allowCredentials?.length);
  });

  it("rejects a forged registration", async () => {
    const response = forged({ clientDataJSON: "e30", attestationObject: "oA" });
    await assert.rejects(webauthn.verifyRegistration(response, "abc"), {
      code: "PASSKEY_REGISTRATION_FAILED",
    });
  });

  it("rejects a forged assertion", async () => {
    const response = forged({
      clientDataJSON: "e30",
      authenticatorData: "AAAA",
      signature: "AAAA",
    });
    const passkey = {
      credentialId: "AAAA",
      publicKey: new Uint8Array(77),
      counter: 0n,
      transports: [],
    };
    await assert.rejects(
      webauthn.verifyAuthentication(response, "abc", passkey),
      { code: "PASSKEY_AUTH_FAILED" },
    );
  });
});
