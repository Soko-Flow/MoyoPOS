module.exports = {
  EMAIL: { SEND: "send-email" },
  REPORTS: { EXPORT: "export-report" },
  MAINTENANCE: { CLEANUP_TOKENS: "cleanup-expired-tokens" },
  MARKETING: {
    START_CAMPAIGN: "start-campaign",
    SEND: "send-campaign-email",
    START_DUE: "start-due-campaigns",
  },
  NOTIFICATIONS: { ANNOUNCE: "send-announcement" },
  PAYMENTS: {
    RECONCILE: "reconcile-payments",
    SETTLE: "settle-payment",
    REFRESH_ACCOUNTS: "refresh-payment-accounts",
    SUBSCRIPTIONS_TICK: "subscriptions-tick",
  },
};
