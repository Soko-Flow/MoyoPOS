const SECURITY = "SECURITY";
const SYSTEM = "SYSTEM";
const BUSINESS = "BUSINESS";
const LOW = "LOW";
const NORMAL = "NORMAL";
const HIGH = "HIGH";

const CHANNELS = ["IN_APP", "DESKTOP", "EMAIL"];

const CATEGORIES = Object.freeze({
  SECURITY: {
    channels: ["IN_APP", "DESKTOP", "EMAIL"],
    locked: ["IN_APP", "EMAIL"],
    defaults: { IN_APP: true, DESKTOP: true, EMAIL: true },
  },
  ACCOUNT: {
    channels: ["IN_APP", "DESKTOP"],
    locked: ["IN_APP"],
    defaults: { IN_APP: true, DESKTOP: true },
  },
  SYSTEM: {
    channels: ["IN_APP", "DESKTOP"],
    locked: ["IN_APP"],
    defaults: { IN_APP: true, DESKTOP: true },
  },
  BUSINESS: {
    channels: ["IN_APP", "DESKTOP"],
    locked: ["IN_APP"],
    defaults: { IN_APP: true, DESKTOP: true },
  },
});

const SECURITY_LINK = "/app/settings/security/";
// The desktop app's Billing page, opened on this business.
const billingLink = (companyId) =>
  companyId
    ? `/app/billing/?id=${encodeURIComponent(companyId)}`
    : "/app/billing/";
const NOT_YOU = "If this wasn't you, change your password now.";

const PLATFORMS = { windows: "Windows", macos: "macOS", linux: "Linux" };

const MFA_TEXT = {
  "app-enabled": [
    "Authenticator app turned on",
    "Signing in now asks for a code from your authenticator app.",
  ],
  "app-disabled": [
    "Authenticator app turned off",
    "Signing in no longer asks for a code from your authenticator app.",
  ],
  "email-enabled": [
    "Email codes turned on",
    "Signing in now asks for a code sent to your email.",
  ],
  "email-disabled": [
    "Email codes turned off",
    "Signing in no longer asks for a code sent to your email.",
  ],
  "codes-regenerated": [
    "New backup codes created",
    "Your old backup codes no longer work.",
  ],
  "code-used": ["A backup code was used", "A backup code was used to sign in."],
  "reset-by-admin": [
    "Two-factor sign-in turned off",
    "An administrator turned off two-factor sign-in and removed your backup codes. Turn it on again from your security settings.",
  ],
};

const type = (category, priority, fields, render) =>
  Object.freeze({ category, priority, fields, render });

const TYPES = Object.freeze({
  "security.new_sign_in": type(
    SECURITY,
    HIGH,
    ["deviceName", "platform", "location"],
    ({ deviceName, platform, location }) => {
      const where = [
        deviceName ?? "A new device",
        PLATFORMS[platform] ? `(${PLATFORMS[platform]})` : null,
      ]
        .filter(Boolean)
        .join(" ");
      return {
        title: "New sign-in to your account",
        body: `${where}${location ? ` · ${location}` : ""}. ${NOT_YOU}`,
        link: SECURITY_LINK,
      };
    },
  ),

  "security.password_changed": type(SECURITY, HIGH, ["action"], ({ action }) =>
    action === "reset"
      ? {
          title: "Your password was reset",
          body: "Your password was reset with an email code and every device was signed out. If this wasn't you, reset it again and turn on two-factor sign-in.",
          link: SECURITY_LINK,
        }
      : {
          title: "Your password was changed",
          body: `Your other devices were signed out. ${NOT_YOU}`,
          link: SECURITY_LINK,
        },
  ),

  "security.passkey_added": type(SECURITY, NORMAL, ["name"], ({ name }) => ({
    title: "Passkey added",
    body: `"${name ?? "Passkey"}" can now be used to sign in. If this wasn't you, remove it and change your password.`,
    link: SECURITY_LINK,
  })),

  "security.passkey_removed": type(SECURITY, NORMAL, ["name"], ({ name }) => ({
    title: "Passkey removed",
    body: `"${name ?? "Passkey"}" can no longer be used to sign in.`,
    link: SECURITY_LINK,
  })),

  "security.mfa_changed": type(
    SECURITY,
    NORMAL,
    ["action", "remaining"],
    ({ action, remaining }) => {
      const [title, body] = MFA_TEXT[action] ?? [
        "Two-factor sign-in changed",
        "Your two-factor sign-in settings changed.",
      ];
      const left =
        typeof remaining === "number" ? ` ${remaining} backup codes left.` : "";
      return { title, body: `${body}${left}`, link: SECURITY_LINK };
    },
  ),

  "security.token_reuse": type(SECURITY, HIGH, [], () => ({
    title: "A session was signed out to protect you",
    body: `An old sign-in token was used again, so that session was ended. ${NOT_YOU}`,
    link: SECURITY_LINK,
  })),

  "system.announcement": type(
    SYSTEM,
    NORMAL,
    ["announcementId", "title", "body", "link"],
    ({ title, body, link }) => ({
      title: title ?? "Announcement",
      body: body ?? "",
      link: link ?? null,
    }),
  ),

  "billing.renewal_due": type(
    BUSINESS,
    NORMAL,
    ["company", "companyId", "planName", "daysLeft", "trial", "endsAt"],
    ({ company, companyId, planName, daysLeft, trial }) => {
      const days = `${daysLeft} day${daysLeft === 1 ? "" : "s"}`;
      return {
        title: trial ? `Trial ends in ${days}` : `Plan ends in ${days}`,
        body: `Pay for ${planName ?? "your plan"} to keep ${company ?? "your business"} running.`,
        link: billingLink(companyId),
      };
    },
  ),

  "billing.past_due": type(
    BUSINESS,
    HIGH,
    ["company", "companyId", "planName", "graceEndsAt"],
    ({ company, companyId, graceEndsAt }) => ({
      title: "Payment overdue",
      body: `Pay before ${graceEndsAt ?? "the grace period ends"} or ${company ?? "your business"} becomes read-only.`,
      link: billingLink(companyId),
    }),
  ),

  "billing.read_only": type(
    BUSINESS,
    HIGH,
    ["company", "companyId", "planName"],
    ({ company, companyId }) => ({
      title: "Your business is read-only",
      body: `${company ?? "Your business"} can't make sales or changes until the plan is paid.`,
      link: billingLink(companyId),
    }),
  ),

  "billing.canceled": type(
    BUSINESS,
    HIGH,
    ["company", "companyId", "planName"],
    ({ company, companyId }) => ({
      title: "Plan ended",
      body: `${company ?? "Your business"} is read-only. Pay for a plan to continue.`,
      link: billingLink(companyId),
    }),
  ),

  "billing.payment_succeeded": type(
    BUSINESS,
    NORMAL,
    ["company", "companyId", "planName", "amount", "periodEnd"],
    ({ companyId, planName, amount, periodEnd }) => ({
      title: "Payment received",
      body: `${amount ?? "Your payment"} for ${planName ?? "your plan"}.${periodEnd ? ` Paid until ${periodEnd}.` : ""}`,
      link: billingLink(companyId),
    }),
  ),

  "billing.payment_failed": type(
    BUSINESS,
    HIGH,
    ["company", "companyId", "planName", "amount"],
    ({ companyId, planName, amount }) => ({
      title: "Payment failed",
      body: `${amount ?? "The payment"} for ${planName ?? "your plan"} didn't go through. Try again.`,
      link: billingLink(companyId),
    }),
  ),
});

const VISIBLE_CATEGORIES = Object.keys(CATEGORIES).filter((category) =>
  Object.values(TYPES).some((spec) => spec.category === category),
);

module.exports = { TYPES, CATEGORIES, CHANNELS, VISIBLE_CATEGORIES, LOW };
