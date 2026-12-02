const argon2 = require("argon2");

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

module.exports = { hashPassword, verifyPassword };
