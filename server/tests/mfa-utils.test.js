require("./helpers/setup");
process.env.AUTH_OTP_PEPPER = Buffer.alloc(32, 9).toString("base64");
process.env.AUTH_MFA_ENCRYPTION_KEY = Buffer.alloc(32, 5).toString("base64");

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const totp = require("../src/modules/auth/utils/totp");
const {
  encryptSecret,
  decryptSecret,
} = require("../src/modules/auth/utils/secretBox");
const recovery = require("../src/modules/auth/utils/recoveryCodes");

const RFC_SECRET = totp.base32Encode(Buffer.from("12345678901234567890"));

describe("totp", () => {
  it("encodes base32 like RFC 4648", () => {
    assert.equal(totp.base32Encode(Buffer.from("foobar")), "MZXW6YTBOI");
    assert.equal(totp.base32Decode("MZXW6YTBOI======").toString(), "foobar");
    assert.equal(RFC_SECRET, "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  });

  it("matches the RFC 6238 SHA-1 test vectors (last 6 digits)", () => {
    const vectors = [
      [59, "287082"],
      [1111111109, "081804"],
      [1111111111, "050471"],
      [1234567890, "005924"],
      [2000000000, "279037"],
      [20000000000, "353130"],
    ];
    for (const [seconds, code] of vectors) {
      assert.equal(totp.generateCode(RFC_SECRET, seconds * 1000), code);
    }
  });

  it("accepts one step of clock drift and no more", () => {
    const now = 1111111111 * 1000;
    const step = Math.floor(now / 30_000);
    const at = (offset) => totp.generateCode(RFC_SECRET, now + offset);

    assert.equal(totp.matchCode(RFC_SECRET, at(0), now), step);
    assert.equal(totp.matchCode(RFC_SECRET, at(-30_000), now), step - 1);
    assert.equal(totp.matchCode(RFC_SECRET, at(30_000), now), step + 1);
    assert.equal(totp.matchCode(RFC_SECRET, at(-90_000), now), null);
    assert.equal(totp.matchCode(RFC_SECRET, "12345", now), null);
  });

  it("builds an otpauth URL for authenticator apps", () => {
    const url = totp.otpauthUrl({
      secret: RFC_SECRET,
      account: "a@test.marketflows.com",
      issuer: "MarketFlow",
    });
    assert.ok(
      url.startsWith("otpauth://totp/MarketFlow:a%40test.marketflows.com?"),
    );
    assert.ok(url.includes(`secret=${RFC_SECRET}`));
    assert.ok(url.includes("issuer=MarketFlow"));
  });
});

describe("secret box", () => {
  it("round-trips for the same user only", () => {
    const box = encryptSecret("JBSWY3DPEHPK3PXP", "user-1");
    assert.equal(decryptSecret(box, "user-1"), "JBSWY3DPEHPK3PXP");
    assert.throws(() => decryptSecret(box, "user-2"));
  });

  it("rejects a tampered ciphertext", () => {
    const parts = encryptSecret("JBSWY3DPEHPK3PXP", "user-1").split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    assert.throws(() => decryptSecret(parts.join("."), "user-1"));
  });
});

describe("recovery codes", () => {
  it("generates readable XXXXX-XXXXX codes", () => {
    const code = recovery.generateRecoveryCode();
    assert.match(code, /^[A-HJKMNP-TV-Z2-9]{5}-[A-HJKMNP-TV-Z2-9]{5}$/);
    assert.ok(recovery.isRecoveryCodeShape(code));
  });

  it("hashes ignoring case and dashes, separately per user", () => {
    const code = "K7MPQ-2WXRT";
    assert.equal(
      recovery.hashRecoveryCode("u1", code),
      recovery.hashRecoveryCode("u1", "k7mpq2wxrt"),
    );
    assert.notEqual(
      recovery.hashRecoveryCode("u1", code),
      recovery.hashRecoveryCode("u2", code),
    );
  });
});
