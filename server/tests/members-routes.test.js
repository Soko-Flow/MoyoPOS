require("./helpers/setup");
process.env.SITE_URL = "https://moyopos.test/";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const app = require("../app");
const { renderEmail } = require("../src/emails");
const schema = require("../src/modules/companies/validation/members.schema");
const {
  hashToken,
  inviteUrl,
} = require("../src/modules/companies/services/invitations.service");

const companyId = "6f1c2a4e-8a7b-4c1d-9e2f-3a4b5c6d7e8f";
const token = "a".repeat(43);

describe("team routes without a session", () => {
  it("need a signed-in user", async () => {
    const calls = [
      request(app).get(`/api/v1/companies/${companyId}/members`),
      request(app).get(`/api/v1/companies/${companyId}/invitations`),
      request(app)
        .post(`/api/v1/companies/${companyId}/invitations`)
        .send({ email: "a@b.co", role: "CASHIER", allEstablishments: true }),
      request(app).delete(
        `/api/v1/companies/${companyId}/members/${companyId}`,
      ),
      request(app)
        .post("/api/v1/invitations/join")
        .send({ token, pin: "1234" }),
      request(app).get(`/api/v1/companies/${companyId}/me`),
      request(app)
        .put(`/api/v1/companies/${companyId}/me/pin`)
        .send({ pin: "1234" }),
      request(app).get(`/api/v1/companies/${companyId}/me/activity`),
    ];
    for (const res of await Promise.all(calls)) assert.equal(res.status, 401);
  });
});

describe("public invitation routes", () => {
  it("check the token and the form", async () => {
    const bad = await request(app)
      .post("/api/v1/invitations/lookup")
      .send({ token: "short" });
    assert.equal(bad.status, 422);

    it("checks the token on decline", async () => {
      const bad = await request(app)
        .post("/api/v1/invitations/decline")
        .send({ token: "short" });
      assert.equal(bad.status, 422);

      const extra = await request(app)
        .post("/api/v1/invitations/decline")
        .send({ token, reason: "no" });
      assert.equal(extra.status, 422);
    });

    const inUrl = await request(app).post(
      `/api/v1/invitations/lookup?token=${token}`,
    );
    assert.equal(inUrl.status, 422);

    const cases = [
      { token, name: "Amani", password: "short", pin: "1234" },
      { token, name: "Amani", password: "Long-enough-pass-1", pin: "12" },
      { token, name: "Amani", password: "Long-enough-pass-1", pin: "abcd" },
      { token, name: "", password: "Long-enough-pass-1", pin: "1234" },
      {
        token,
        name: "Amani",
        password: "Long-enough-pass-1",
        pin: "1234",
        email: "other@test.co",
      },
    ];
    for (const body of cases) {
      const res = await request(app)
        .post("/api/v1/invitations/accept")
        .send(body);
      assert.equal(res.status, 422, JSON.stringify(body));
    }
  });
});

describe("team schemas", () => {
  const parse = (body) =>
    schema.createInvitation.safeParse({ params: { companyId }, body });

  it("need locations unless the member works at all of them", () => {
    assert.equal(parse({ email: "A@B.co", role: "CASHIER" }).success, false);
    assert.equal(
      parse({ email: "a@b.co", role: "CASHIER", allEstablishments: true })
        .success,
      true,
    );
    assert.equal(
      parse({
        email: "a@b.co",
        role: "CASHIER",
        allEstablishments: true,
        establishmentIds: [companyId],
      }).success,
      false,
    );
    const ok = parse({
      email: "A@B.co",
      role: "CASHIER",
      establishmentIds: [companyId],
    });
    assert.equal(ok.success, true);
    assert.equal(ok.data.body.email, "a@b.co");
  });

  it("only accept business roles", () => {
    for (const role of ["SYSTEM_ADMIN", "owner", "BOSS"]) {
      const res = parse({ email: "a@b.co", role, allEstablishments: true });
      assert.equal(res.success, false, role);
    }
  });

  it("need a change to update a member", () => {
    const parseUpdate = (body) =>
      schema.updateMember.safeParse({
        params: { companyId, memberId: companyId },
        body,
      });
    assert.equal(parseUpdate({}).success, false);
    assert.equal(parseUpdate({ role: "MANAGER" }).success, true);
    assert.equal(
      parseUpdate({ allEstablishments: true, establishmentIds: [companyId] })
        .success,
      false,
    );
  });
});

describe("invitation links", () => {
  it("keep the token in the fragment", () => {
    assert.equal(inviteUrl(token), `https://moyopos.test/invite/#${token}`);
    assert.match(hashToken(token), /^[0-9a-f]{64}$/);
  });
});

describe("company-invitation email", () => {
  const variables = {
    company: "Hôtel <Kivu>",
    inviter: "Jane Owner",
    role: "Cashier",
    url: `https://moyopos.com/invite/#${token}`,
    expires: "11 Dec 2026, 14:00 CAT",
  };

  it("renders the link and escapes the names", () => {
    const email = renderEmail({ template: "company-invitation", variables });
    assert.equal(email.subject, "Join Hôtel <Kivu> on Moyo");
    assert.match(email.text, /Jane Owner invited you to join Hôtel <Kivu>/);
    assert.ok(email.text.includes(variables.url));
    assert.ok(email.html.includes("Hôtel &lt;Kivu&gt;"));
    assert.ok(!email.html.includes("<Kivu>"));
    assert.ok(email.html.includes(`href="${variables.url}"`));
  });

  it("refuses links that aren't http(s)", () => {
    assert.throws(
      () =>
        renderEmail({
          template: "company-invitation",
          variables: { ...variables, url: "javascript:alert(1)" },
        }),
      /Invalid company-invitation/,
    );
  });

  it("explains an account deleted by a business", () => {
    const email = renderEmail({
      template: "account-deleted",
      variables: {
        name: "Amani",
        by: "company",
        company: "Hôtel Kivu",
        time: "4 Dec 2026, 15:00 CAT",
      },
    });
    assert.match(email.text, /Hôtel Kivu removed you from its team/);
  });
});
