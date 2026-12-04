require("./helpers/setup");
const hasDb = Boolean(process.env.TEST_DATABASE_URL);
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "";
process.env.AUTH_ACCESS_TOKEN_SECRET = Buffer.alloc(32, 7).toString("base64");
process.env.AUTH_OTP_PEPPER = Buffer.alloc(32, 9).toString("base64");
process.env.AUTH_MFA_ENCRYPTION_KEY = Buffer.alloc(32, 5).toString("base64");
process.env.AUTH_RATE_LIMIT_MAX = "1000";
process.env.GEOIP_DB_PATH = "";

const { randomUUID } = require("node:crypto");
const { describe, it, before, after, mock } = require("node:test");
const assert = require("node:assert/strict");

const queues = require("../src/queues");
mock.method(queues, "enqueue", () => Promise.resolve({ id: "1" }));

const request = require("supertest");
const app = require("../app");
const { getPrisma, disconnectPrisma } = require("../src/lib/database");
const { hashPassword } = require("../src/modules/auth/utils/password");
const notifications = require("../src/modules/notifications/notification.service");

const DAY_MS = 24 * 60 * 60 * 1000;
const PASSWORD = "Integration-Pass-01";
const email = `notify-${randomUUID()}@test.moyopos.com`;
const otherEmail = `notify-other-${randomUUID()}@test.moyopos.com`;
let userId;
let otherId;
let token;

const device = () => ({
  id: randomUUID(),
  name: "CI laptop",
  platform: "linux",
});

async function login() {
  const res = await request(app)
    .post("/api/v1/auth/login")
    .send({ email, password: PASSWORD, device: device() });
  assert.equal(res.status, 200);
  return res.body.data.tokens.accessToken;
}

const api = (method, path) =>
  request(app)
    [method](`/api/v1/notifications${path}`)
    .set("Authorization", `Bearer ${token}`);

async function readUntil(reader, state, pattern) {
  const decoder = new TextDecoder();
  while (!pattern.test(state.buffer)) {
    const { value, done } = await reader.read();
    if (done) throw new Error("Stream ended early");
    state.buffer += decoder.decode(value, { stream: true });
  }
}

describe("notifications against a real database", { skip: !hasDb }, () => {
  before(async () => {
    const prisma = getPrisma();
    const passwordHash = await hashPassword(PASSWORD);
    const base = {
      status: "ACTIVE",
      emailVerifiedAt: new Date(),
      passwordHash,
    };
    userId = (
      await prisma.user.create({ data: { ...base, name: "Notify", email } })
    ).id;
    otherId = (
      await prisma.user.create({
        data: { ...base, name: "Other", email: otherEmail },
      })
    ).id;
    await login();
    token = await login();
  });

  after(async () => {
    await getPrisma().user.deleteMany({
      where: { email: { in: [email, otherEmail] } },
    });
    await disconnectPrisma();
  });

  it("tells the user about a sign-in from a new device", async () => {
    const res = await api("get", "");
    assert.equal(res.status, 200);
    const alerts = res.body.data.filter(
      (n) => n.type === "security.new_sign_in",
    );
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].priority, "HIGH");
    assert.match(alerts[0].body, /CI laptop \(Linux\)/);
    assert.equal(alerts[0].readAt, null);
    assert.equal(typeof alerts[0].seq, "string");
  });

  it("counts, reads and deletes", async () => {
    await getPrisma().notification.deleteMany({ where: { userId } });
    for (const name of ["YubiKey", "Phone"])
      await notifications.notify("security.passkey_added", {
        userId,
        data: { name },
      });

    let res = await api("get", "/unread-count");
    assert.equal(res.body.data.count, 2);

    const unread = (await api("get", "?unread=true")).body.data;
    assert.equal(unread.length, 2);

    res = await api("post", `/${unread[0].id}/read`);
    assert.equal(res.status, 200);
    assert.ok(res.body.data.readAt);
    assert.equal((await api("get", "/unread-count")).body.data.count, 1);

    res = await api("post", "/read-all");
    assert.equal(res.body.data.updated, 1);
    assert.equal((await api("get", "/unread-count")).body.data.count, 0);

    res = await api("delete", `/${unread[0].id}`);
    assert.equal(res.status, 204);
    res = await api("delete", `/${unread[0].id}`);
    assert.equal(res.status, 404);
  });

  it("hides another user's notifications", async () => {
    const row = await notifications.notify("security.passkey_added", {
      userId: otherId,
      data: { name: "Theirs" },
    });
    assert.equal((await api("post", `/${row.id}/read`)).status, 404);
    assert.equal((await api("delete", `/${row.id}`)).status, 404);
  });

  it("keeps security email on and lets desktop toasts be turned off", async () => {
    let res = await api("get", "/preferences");
    const security = res.body.data.find((c) => c.category === "SECURITY");
    const byChannel = Object.fromEntries(
      security.channels.map((c) => [c.channel, c]),
    );
    assert.deepEqual(byChannel.EMAIL, {
      channel: "EMAIL",
      enabled: true,
      locked: true,
    });
    assert.equal(byChannel.DESKTOP.enabled, true);

    res = await api("put", "/preferences").send({
      preferences: [
        { category: "SECURITY", channel: "DESKTOP", enabled: false },
      ],
    });
    assert.equal(res.status, 200);
    const desktop = res.body.data[0].channels.find(
      (c) => c.channel === "DESKTOP",
    );
    assert.equal(desktop.enabled, false);

    res = await api("put", "/preferences").send({
      preferences: [{ category: "SECURITY", channel: "EMAIL", enabled: false }],
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "NOTIFICATION_CHANNEL_REQUIRED");

    await api("put", "/preferences").send({
      preferences: [
        { category: "SECURITY", channel: "DESKTOP", enabled: true },
      ],
    });
  });

  it("streams new notifications and replays missed ones", async () => {
    const server = app.listen(0);
    const url = `http://127.0.0.1:${server.address().port}/api/v1/notifications/stream`;
    try {
      const first = new AbortController();
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: first.signal,
      });
      assert.equal(res.status, 200);
      assert.match(res.headers.get("content-type"), /text\/event-stream/);

      const reader = res.body.getReader();
      const state = { buffer: "" };
      await readUntil(reader, state, /event: ready/);

      const row = await notifications.notify("security.passkey_removed", {
        userId,
        data: { name: "Old key" },
      });
      await readUntil(reader, state, /event: notification\ndata: [^\n]*\n\n/);
      assert.match(state.buffer, new RegExp(`id: ${row.seq}\\n`));
      assert.match(state.buffer, /"desktop":true/);
      first.abort();

      await notifications.notify("security.passkey_added", {
        userId,
        data: { name: "New key" },
      });

      const second = new AbortController();
      const replay = await fetch(url, {
        headers: {
          Authorization: `Bearer ${token}`,
          "Last-Event-ID": String(row.seq),
        },
        signal: second.signal,
      });
      const replayState = { buffer: "" };
      await readUntil(
        replay.body.getReader(),
        replayState,
        /data: [^\n]*New key[^\n]*\n\n/,
      );
      assert.doesNotMatch(replayState.buffer, /Old key/);
      second.abort();
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  it("removes old read notifications and keeps recent unread ones", async () => {
    const prisma = getPrisma();
    const row = notifications.buildRow("security.token_reuse", { userId });
    const longAgo = new Date(Date.now() - 200 * DAY_MS);
    const monthsAgo = new Date(Date.now() - 100 * DAY_MS);
    await prisma.notification.create({
      data: { ...row, createdAt: longAgo, readAt: longAgo },
    });
    await prisma.notification.create({
      data: { ...row, createdAt: monthsAgo },
    });

    assert.ok((await notifications.deleteOld()) >= 1);

    const left = await prisma.notification.findMany({
      where: { userId, createdAt: { lt: new Date(Date.now() - 90 * DAY_MS) } },
    });
    assert.equal(left.length, 1);
    assert.equal(left[0].readAt, null);
  });
});
