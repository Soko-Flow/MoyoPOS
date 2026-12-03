const { RedisStore } = require("rate-limit-redis");
const { getRedis } = require("./redis");

function createRateLimitStore(name) {
  const redis = getRedis();
  if (!redis) return undefined;

  return new RedisStore({
    prefix: `marketflow:rl:${name}:`,
    sendCommand: (command, ...args) => redis.call(command, ...args),
  });
}

module.exports = { createRateLimitStore };
