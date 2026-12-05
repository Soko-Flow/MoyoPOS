const { createHmac, randomInt } = require("node:crypto");
const config = require("../auth.config");

const ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
const LENGTH = 10;
const SHAPE = new RegExp(`^[${ALPHABET}]{${LENGTH}}$`);

function generateRecoveryCode() {
  let raw = "";
  for (let i = 0; i < LENGTH; i++) raw += ALPHABET[randomInt(ALPHABET.length)];
  return `${raw.slice(0, 5)}-${raw.slice(5)}`;
}

const normalizeRecoveryCode = (code) =>
  String(code).toUpperCase().replace(/[\s-]/g, "");

const isRecoveryCodeShape = (code) => SHAPE.test(normalizeRecoveryCode(code));

const hashRecoveryCode = (userId, code) =>
  createHmac("sha256", config.otpPepper())
    .update(`recovery:${userId}:${normalizeRecoveryCode(code)}`)
    .digest("hex");

module.exports = {
  generateRecoveryCode,
  isRecoveryCodeShape,
  hashRecoveryCode,
};
