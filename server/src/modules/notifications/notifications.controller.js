const Sentry = require("@sentry/node");
const env = require("../../config/env");
const logger = require("../../lib/logger").child({ module: "notifications" });
const { ok, noContent, paginated } = require("../../utils/response");
const notificationService = require("./notification.service");
const hub = require("./notification.hub");

exports.list = async (req, res) => {
  const { page, limit, unread, category } = req.valid.query;
  const { items, total } = await notificationService.list(req.user.id, {
    page,
    limit,
    unread,
    category,
  });
  return paginated(res, items, { page, limit, total });
};

exports.unreadCount = async (req, res) =>
  ok(res, { count: await notificationService.unreadCount(req.user.id) });

exports.read = async (req, res) =>
  ok(res, await notificationService.markRead(req.user.id, req.valid.params.id));

exports.readAll = async (req, res) =>
  ok(res, await notificationService.markAllRead(req.user.id));

exports.remove = async (req, res) => {
  await notificationService.remove(req.user.id, req.valid.params.id);
  return noContent(res);
};

exports.getPreferences = async (req, res) =>
  ok(res, await notificationService.getPreferences(req.user.id));

exports.setPreferences = async (req, res) =>
  ok(
    res,
    await notificationService.setPreferences(
      req.user.id,
      req.valid.body.preferences,
    ),
  );

exports.stream = async (req, res) => {
  const userId = req.user.id;

  res.status(200).set({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
  res.write("retry: 5000\n\n");

  const removeStream = hub.addStream(userId, res);
  const heartbeat = setInterval(
    () => res.write(": ping\n\n"),
    env.NOTIFICATION_HEARTBEAT_SECONDS * 1000,
  ).unref();
  const expiry = setTimeout(
    () => {
      hub.send(res, "expired", {});
      res.end();
    },
    Math.max(0, req.user.tokenExpiresAt - Date.now()),
  ).unref();

  res.on("close", () => {
    clearInterval(heartbeat);
    clearTimeout(expiry);
    removeStream();
  });

  try {
    const snapshot = await notificationService.streamSnapshot(
      userId,
      req.valid.headers["last-event-id"],
    );
    hub.send(res, "ready", {
      unreadCount: snapshot.unreadCount,
      truncated: snapshot.truncated,
    });
    for (const item of snapshot.missed) {
      hub.send(res, "notification", item, item.seq);
    }
  } catch (err) {
    logger.error({ err, userId }, "Could not start the notification stream");
    Sentry.captureException(err);
    res.end();
  }
};
