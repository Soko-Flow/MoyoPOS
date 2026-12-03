const Redis = require("ioredis");
const env = require("../config/env");
const logger = require("./logger").child({ module: "redis" });

let client = null;

function createClient(name, options = {}) {
  if (!env.REDIS_URL) return null;

  const log = logger.child({ connection: name });
  let lastErrorLog = 0;

  const redis = new Redis(env.REDIS_URL, {
    connectionName: `marketflow-${name}`,
    connectTimeout: 5000,
    retryStrategy: (times) => Math.min(times * 200, 2000),
    ...options,
  });

  redis.on("ready", () => log.info("Redis ready"));
  redis.on("close", () => log.warn("Redis connection closed"));
  redis.on("error", (err) => {
    const now = Date.now();
    if (now - lastErrorLog > 10_000) {
      lastErrorLog = now;
      log.error({ err }, "Redis error");
    }
  });

  return redis;
}

function getRedis() {
  if (!env.REDIS_URL) return null;
  if (!client) client = createClient("server", { maxRetriesPerRequest: 2 });
  return client;
}

async function pingRedis() {
  const redis = getRedis();
  if (!redis) return "disabled";
  try {
    const reply = await Promise.race([
      redis.ping(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("timeout")), 1000).unref(),
      ),
    ]);
    return reply === "PONG" ? "up" : "down";
  } catch {
    return "down";
  }
}

async function closeRedis() {
  if (!client) return;
  const current = client;
  client = null;
  try {
    await current.quit();
  } catch {
    current.disconnect();
  }
}

module.exports = { createClient, getRedis, pingRedis, closeRedis };
