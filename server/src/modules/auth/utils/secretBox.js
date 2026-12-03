const {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} = require("node:crypto");
const config = require("../auth.config");

function encryptSecret(plaintext, userId) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", config.mfaEncryptionKey(), iv);
  cipher.setAAD(Buffer.from(userId));
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

function decryptSecret(box, userId) {
  const [version, iv, tag, ciphertext] = String(box).split(".");
  if (version !== "v1" || !iv || !tag || !ciphertext) {
    throw new Error("Unknown secret format");
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    config.mfaEncryptionKey(),
    Buffer.from(iv, "base64url"),
  );
  decipher.setAAD(Buffer.from(userId));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertext, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

module.exports = { encryptSecret, decryptSecret };
