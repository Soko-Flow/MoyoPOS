const argon2 = require("argon2");
const { randomBytes } = require("node:crypto");

const options = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
};

function hashPassword(password) {
  return argon2.hash(password, options);
}

function verifyPassword(password, passwordHash) {
  return argon2.verify(passwordHash, password);
}

function needsRehash(passwordHash) {
  return argon2.needsRehash(passwordHash, options);
}

let dummyHash;
function getDummyHash() {
  dummyHash ??= hashPassword(randomBytes(32).toString("hex"));
  return dummyHash;
}

async function checkPassword(password, passwordHash) {
  const hash = passwordHash ?? (await getDummyHash());
  const ok = await verifyPassword(password, hash).catch(() => false);
  return Boolean(passwordHash) && ok;
}

module.exports = { hashPassword, verifyPassword, needsRehash, checkPassword };
