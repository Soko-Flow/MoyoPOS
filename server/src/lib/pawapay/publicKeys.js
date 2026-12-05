const crypto = require("node:crypto");
const logger = require("../logger").child({ module: "pawapay" });

const TTL_MS = 24 * 60 * 60 * 1000;
const MIN_REFRESH_MS = 5 * 60 * 1000;

const cache = new Map();

const loading = new Map();

function toKey(raw) {
  if (typeof raw !== "string" || !raw) return null;
  try {
    return raw.includes("-----BEGIN")
      ? crypto.createPublicKey(raw)
      : crypto.createPublicKey({
          key: Buffer.from(raw, "base64"),
          format: "der",
          type: "spki",
        });
  } catch {
    return null;
  }
}

async function load(client) {
  const list = await client.publicKeys();
  const keys = new Map();
  for (const item of Array.isArray(list) ? list : []) {
    const key = toKey(item?.key);
    if (typeof item?.id === "string" && key) keys.set(item.id, key);
  }
  if (keys.size === 0)
    throw new Error("pawaPay returned no usable public keys");
  const entry = { keys, loadedAt: Date.now() };
  cache.set(client.environment, entry);
  return entry;
}

async function refresh(client) {
  const running = loading.get(client.environment);
  if (running) return await running;
  const task = load(client).finally(() => loading.delete(client.environment));
  loading.set(client.environment, task);
  return await task;
}

async function publicKey(client, keyId) {
  const entry = cache.get(client.environment);
  const age = entry ? Date.now() - entry.loadedAt : Infinity;
  if (entry?.keys.has(keyId) && age < TTL_MS) return entry.keys.get(keyId);
  if (age < MIN_REFRESH_MS) return entry.keys.get(keyId) ?? null;
  try {
    return (await refresh(client)).keys.get(keyId) ?? null;
  } catch (err) {
    logger.error(
      { err, environment: client.environment },
      "Could not load pawaPay public keys",
    );
    return entry?.keys.get(keyId) ?? null;
  }
}

function clear() {
  cache.clear();
  loading.clear();
}

module.exports = { publicKey, clear };
