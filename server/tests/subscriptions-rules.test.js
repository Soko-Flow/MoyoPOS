require("./helpers/setup");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const rules = require("../src/modules/subscriptions/subscriptions.rules");
const { renderEmail } = require("../src/emails");
const { TYPES } = require("../src/modules/notifications/notification.types");

const d = (s) => new Date(`${s}T00:00:00Z`);

describe("subscription rules", () => {
  it("adds months and clamps to the end of the month", () => {
    assert.deepEqual(
      rules.addPeriod(d("2027-01-31"), "MONTHLY"),
      d("2027-02-28"),
    );
    assert.deepEqual(
      rules.addPeriod(d("2028-02-29"), "YEARLY"),
      d("2029-02-28"),
    );
    assert.deepEqual(
      rules.addPeriod(d("2027-03-15"), "MONTHLY", -1),
      d("2027-02-15"),
    );
  });

  it("works out the status from the period end", () => {
    const now = d("2027-01-10");
    const at = (status, end, extra = {}) =>
      rules.effectiveStatus(
        {
          status,
          currentPeriodEnd: end && d(end),
          cancelAtPeriodEnd: false,
          ...extra,
        },
        now,
      );
    assert.equal(at("TRIALING", "2027-01-20"), "TRIALING");
    assert.equal(at("TRIALING", "2027-01-05"), "PAST_DUE");
    assert.equal(at("ACTIVE", "2027-01-05"), "PAST_DUE");
    assert.equal(at("ACTIVE", "2027-01-03"), "READ_ONLY");
    assert.equal(
      at("ACTIVE", "2027-01-05", { cancelAtPeriodEnd: true }),
      "CANCELED",
    );
    assert.equal(at("INCOMPLETE", "2027-01-08"), "INCOMPLETE");
    assert.equal(at("INCOMPLETE", "2027-01-01"), "READ_ONLY");
    assert.equal(at("READ_ONLY", "2026-01-01"), "READ_ONLY");
    assert.equal(at("ACTIVE", null), "ACTIVE");
    assert.equal(rules.effectiveStatus(null), null);
    assert.ok(rules.isReadOnly("READ_ONLY"));
    assert.ok(rules.isReadOnly("CANCELED"));
    assert.ok(!rules.isReadOnly("PAST_DUE"));
    assert.ok(!rules.isReadOnly(null));
  });

  it("converts USD to the local currency, rounding up to whole units", () => {
    assert.equal(rules.toLocalMinor(1000, "CDF", "2850.5"), 2850500n);
    assert.equal(rules.toLocalMinor(999, "XOF", "600"), 5994n);
    assert.equal(rules.toLocalMinor(1, "XOF", "655.957"), 7n);
    assert.equal(rules.toLocalMinor(1234, "USD", "1"), 1234n);
    assert.equal(rules.minorToValue(2850500n, "CDF"), 28505);
  });

  it("prorates an upgrade over the time left", () => {
    // Period Jan 1 → Feb 1 (31 days), 15 days left, 20 USD difference.
    const end = d("2027-02-01");
    const now = d("2027-01-17");
    assert.equal(rules.prorateCents(1000, 3000, end, "MONTHLY", now), 968);
    assert.equal(rules.prorateCents(3000, 1000, end, "MONTHLY", now), 0);
    assert.equal(rules.prorateCents(1000, 3000, end, "MONTHLY", end), 0);
  });

  it("picks the reminder stage", () => {
    assert.deepEqual(
      [8, 7, 4, 3, 2, 1].map(rules.reminderStageFor),
      [0, 1, 1, 2, 2, 3],
    );
  });

  it("tells free plans apart", () => {
    assert.ok(rules.isFree({ monthlyPriceCents: 0, yearlyPriceCents: null }));
    assert.ok(!rules.isFree({ monthlyPriceCents: 0, yearlyPriceCents: 100 }));
    assert.ok(!rules.isFree({ monthlyPriceCents: 500, yearlyPriceCents: 0 }));
  });
});

describe("subscription notices", () => {
  it("renders every email kind and escapes the company name", () => {
    for (const kind of [
      "renewal_due",
      "past_due",
      "read_only",
      "canceled",
      "payment_succeeded",
      "payment_failed",
    ]) {
      const mail = renderEmail({
        template: "subscription-notice",
        variables: {
          name: "Amani",
          company: "Bar <Kivu>",
          plan: "Pro",
          kind,
          daysLeft: 3,
          date: "2027-01-31",
          amount: "28,500 CDF",
        },
      });
      assert.ok(mail.subject.length > 0);
      assert.ok(mail.html.includes("Bar &lt;Kivu&gt;"));
      assert.ok(!mail.html.includes("<Kivu>"));
    }
  });

  it("renders the billing notifications", () => {
    const due = TYPES["billing.renewal_due"].render({
      company: "Bar Kivu",
      companyId: "c 1",
      planName: "Pro",
      daysLeft: 1,
      trial: true,
    });
    assert.equal(due.title, "Trial ends in 1 day");
    assert.equal(due.link, "/app/billing/?id=c%201");
    // Without a company id the page opens on the user's first business.
    assert.equal(
      TYPES["billing.past_due"].render({ company: "Bar Kivu" }).link,
      "/app/billing/",
    );
    assert.equal(TYPES["billing.payment_failed"].category, "BUSINESS");
  });
});
