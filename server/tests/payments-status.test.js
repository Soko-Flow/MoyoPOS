require("./helpers/setup");

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const states = require("../src/modules/payments/config/payments.status");

describe("payment status rules", () => {
  it("only moves forward", () => {
    assert.equal(states.transition("CREATED", "ACCEPTED"), "apply");
    assert.equal(states.transition("ACCEPTED", "COMPLETED"), "apply");
    assert.equal(states.transition("ACCEPTED", "ENQUEUED"), "apply");
    assert.equal(states.transition("PROCESSING", "ACCEPTED"), "ignore");
    assert.equal(states.transition("COMPLETED", "COMPLETED"), "same");
    assert.equal(states.transition("COMPLETED", "PROCESSING"), "ignore");
    assert.equal(states.transition("COMPLETED", "FAILED"), "conflict");
    assert.equal(states.transition("ACCEPTED", "SOMETHING_NEW"), "ignore");
    assert.equal(states.transition("ACCEPTED", "CREATED"), "ignore");
  });

  it("checks less often as a payment ages", () => {
    const start = new Date("2026-12-05T10:00:00Z");
    const delay = (count, ageMs) => {
      const now = new Date(start.getTime() + ageMs);
      return states.nextCheckAt(count, start, now).getTime() - now.getTime();
    };
    assert.equal(delay(0, 0), 30_000);
    assert.equal(delay(3, 0), 300_000);
    assert.equal(delay(50, 0), 3_600_000);
    assert.equal(delay(50, 8 * 86_400_000), 86_400_000);
  });
});
