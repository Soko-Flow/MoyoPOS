const { parseArgs } = require("node:util");
const { getPrisma, disconnectPrisma } = require("../src/lib/database");
const { ROLES } = require("../src/modules/admin/admin.roles");
const { renderMarketingEmail } = require("../src/emails/marketing");
const { unsubscribeUrl } = require("../src/modules/marketing/marketing.tokens");
const marketingMailer = require("../src/lib/marketingMailer");

const SAMPLE = `## Hello from MarketFlow

This is a **test** of the marketing email setup.

- It should come from news.marketflows.com
- Your mail app should offer an Unsubscribe button

[Visit MarketFlow](https://marketflows.com)`;

async function main() {
  const { values } = parseArgs({ options: { email: { type: "string" } } });
  if (!values.email)
    throw new Error(
      "Usage: npm run marketing:test -- --email admin@marketflows.com",
    );

  const user = await getPrisma().user.findUnique({
    where: { email: values.email.trim().toLowerCase() },
    select: {
      id: true,
      email: true,
      status: true,
      role: { select: { key: true } },
    },
  });
  if (user?.status !== "ACTIVE" || user.role?.key !== ROLES.SYSTEM_ADMIN)
    throw new Error("Send tests only to an active system admin account");

  const link = unsubscribeUrl(user.id);
  const message = renderMarketingEmail({
    subject: "MarketFlow marketing test",
    preheader: "Checking SES, DKIM and one-click unsubscribe",
    bodyMarkdown: SAMPLE,
    unsubscribeUrl: link,
  });
  const { sesMessageId } = await marketingMailer.sendMarketingMail({
    to: user.email,
    unsubscribeUrl: link,
    ...message,
  });
  console.warn(`Sent. SES message id: ${sesMessageId ?? "not reported"}`);
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    marketingMailer.closeMarketingMailer();
    await disconnectPrisma();
  });
