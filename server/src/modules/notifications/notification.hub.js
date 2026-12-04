const env = require("../../config/env");
const { createClient, getRedis } = require("../../lib/redis");
const logger = require("../../lib/logger").child({
  module: "notifications.hub",
});

const CHANNEL = "moyo:notifications";

const streams = new Map();
let subscriber = null;
let closing = false;

function format(event, data, id) {
  const lines = [];
  if (id !== undefined) lines.push(`id: ${id}`);
  lines.push(`event: ${event}`, `data: ${JSON.stringify(data)}`);
  return `${lines.join("\n")}\n\n`;
}

function send(res, event, data, id) {
  if (res.writableEnded) return;
  res.write(format(event, data, id));
}

function deliverLocal(userId, event, data) {
  const set = streams.get(userId);
  if (!set) return 0;
  const id = event === "notification" ? data.seq : undefined;
  for (const res of set) send(res, event, data, id);
  return set.size;
}

function ensureSubscriber() {
  if (subscriber || !env.REDIS_URL) return;
  subscriber = createClient("notify-sub");
  subscriber.on("message", (channel, raw) => {
    if (channel !== CHANNEL) return;
    try {
      const { userId, event, data } = JSON.parse(raw);
      deliverLocal(userId, event, data);
    } catch (err) {
      logger.warn({ err }, "Ignored a malformed notification message");
    }
  });
  subscriber
    .subscribe(CHANNEL)
    .catch((err) => logger.error({ err }, "Could not subscribe"));
}

function addStream(userId, res) {
  if (closing) {
    res.end();
    return () => {};
  }
  ensureSubscriber();
  let set = streams.get(userId);
  if (!set) {
    set = new Set();
    streams.set(userId, set);
  }
  while (set.size >= env.NOTIFICATION_STREAM_MAX_PER_USER) {
    const oldest = set.values().next().value;
    set.delete(oldest);
    oldest.end();
  }
  set.add(res);

  return () => {
    set.delete(res);
    if (set.size === 0 && streams.get(userId) === set) streams.delete(userId);
  };
}

async function publish(userId, event, data) {
  const redis = getRedis();
  if (redis) {
    try {
      await redis.publish(CHANNEL, JSON.stringify({ userId, event, data }));
      return;
    } catch (err) {
      logger.warn({ err, userId, event }, "Publish failed, delivering locally");
    }
  }
  deliverLocal(userId, event, data);
}

async function closeStreams() {
  closing = true;
  for (const set of streams.values()) {
    for (const res of set) res.end();
  }
  streams.clear();
  if (!subscriber) return;
  const current = subscriber;
  subscriber = null;
  await current.quit().catch(() => current.disconnect());
}

module.exports = {
  format,
  send,
  addStream,
  publish,
  deliverLocal,
  closeStreams,
};
