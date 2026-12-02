const Redis = require("ioredis");
const env = require("../config/env");
const logger = require("./logger").child({ module: "redis" });

let client = null;
let lastErrorLog = 0;

function getRedis() {
  if (!env.REDIS_URL) return null;
  if (client) return client;

  client = new Redis(env.REDIS_URL, {
    connectionName: "sokoflow-server",
    connectTimeout: 5000,
    maxRetriesPerRequest: 2,
    retryStrategy: (times) => Math.min(times * 200, 2000),
  });

  client.on("ready", () => logger.info("Redis ready"));
  client.on("close", () => logger.warn("Redis connection closed"));
  client.on("error", (err) => {
    const now = Date.now();
    if (now - lastErrorLog > 10_000) {
      lastErrorLog = now;
      logger.error({ err }, "Redis error");
    }
  });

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

module.exports = { getRedis, pingRedis, closeRedis };
