require("./helpers/setup");

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const app = require("../app");
const {
  TYPES,
  CATEGORIES,
  CHANNELS,
  VISIBLE_CATEGORIES,
} = require("../src/modules/notifications/notification.types");
const service = require("../src/modules/notifications/notification.service");
const hub = require("../src/modules/notifications/notification.hub");

const fakeRes = () => ({
  chunks: [],
  writableEnded: false,
  write(chunk) {
    this.chunks.push(chunk);
    return true;
  },
  end() {
    this.writableEnded = true;
  },
});

describe("notification catalogue", () => {
  it("gives every type a category, a priority and short text", () => {
    for (const [name, spec] of Object.entries(TYPES)) {
      assert.ok(CATEGORIES[spec.category], name);
      assert.ok(["LOW", "NORMAL", "HIGH"].includes(spec.priority), name);
      const { title, body } = spec.render({});
      assert.ok(title.length > 0 && title.length <= 120, name);
      assert.equal(typeof body, "string", name);
    }
  });

  it("locks in-app on and only locks channels a category offers", () => {
    for (const [name, spec] of Object.entries(CATEGORIES)) {
      assert.ok(spec.locked.includes("IN_APP"), name);
      for (const channel of spec.locked) {
        assert.ok(spec.channels.includes(channel), name);
      }
      for (const channel of spec.channels) {
        assert.ok(CHANNELS.includes(channel), name);
      }
    }
  });

  it("only shows categories that have a type", () => {
    assert.deepEqual(VISIBLE_CATEGORIES, ["SECURITY", "SYSTEM", "BUSINESS"]);
  });
});

describe("buildRow", () => {
  it("keeps only allow-listed data", () => {
    const row = service.buildRow("security.passkey_added", {
      userId: "u1",
      data: { name: "YubiKey", secret: "never stored" },
    });
    assert.deepEqual(row.data, { name: "YubiKey" });
    assert.match(row.body, /YubiKey/);
    assert.equal(row.category, "SECURITY");
    assert.equal(row.link, "/app/settings/security/");
  });

  it("throws for an unknown type", () => {
    assert.throws(
      () => service.buildRow("nope", { userId: "u1" }),
      /Unknown notification type/,
    );
  });

  it("never throws in best-effort mode", async () => {
    assert.equal(await service.notify("nope", { userId: "u1" }), null);
  });
});

describe("notification hub", () => {
  it("writes an event with its data on one line", () => {
    assert.equal(
      hub.format("notification", { text: "a\nb" }, "7"),
      'id: 7\nevent: notification\ndata: {"text":"a\\nb"}\n\n',
    );
  });

  it("delivers only to the user's own streams", async () => {
    const a = fakeRes();
    const b = fakeRes();
    const other = fakeRes();
    const offs = [
      hub.addStream("u1", a),
      hub.addStream("u1", b),
      hub.addStream("u2", other),
    ];
    await hub.publish("u1", "read", { ids: ["n1"] });
    assert.equal(a.chunks.length, 1);
    assert.equal(b.chunks.length, 1);
    assert.equal(other.chunks.length, 0);
    offs.forEach((off) => off());
  });

  it("closes the oldest stream past the per-user limit", () => {
    const list = Array.from({ length: 6 }, fakeRes);
    const offs = list.map((res) => hub.addStream("u3", res));
    assert.ok(list[0].writableEnded);
    assert.ok(!list[5].writableEnded);
    offs.forEach((off) => off());
  });
});

describe("notification preferences", () => {
  it("refuses to turn off a required channel", async () => {
    await assert.rejects(
      service.setPreferences("u1", [
        { category: "SECURITY", channel: "EMAIL", enabled: false },
      ]),
      { code: "NOTIFICATION_CHANNEL_REQUIRED" },
    );
  });
});

describe("notification routes without a database", () => {
  const routes = [
    ["get", "/api/v1/notifications"],
    ["get", "/api/v1/notifications/unread-count"],
    ["get", "/api/v1/notifications/stream"],
    ["get", "/api/v1/notifications/preferences"],
    ["put", "/api/v1/notifications/preferences"],
    ["post", "/api/v1/notifications/read-all"],
  ];
  for (const [method, path] of routes) {
    it(`requires sign-in for ${method.toUpperCase()} ${path}`, async () => {
      const res = await request(app)[method](path);
      assert.equal(res.status, 401);
      assert.equal(res.body.error.code, "UNAUTHORIZED");
    });
  }
});
