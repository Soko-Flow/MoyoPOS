const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

function secureApiUrl(raw: string): string {
  const url = new URL(raw);
  if (url.protocol !== "https:" && !LOOPBACK.has(url.hostname))
    throw new Error(
      "NEXT_PUBLIC_API_URL must use https:// unless it is localhost",
    );
  return raw.replace(/\/+$/, "");
}

export const API_URL = secureApiUrl(
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000",
);
export const API_BASE_URL = `${API_URL}/api/v1`;

const NGROK_HOST = /\.ngrok(-free)?\.(app|dev|io)$/;

/**
 * Headers on every API request. Behind a free ngrok tunnel (development),
 * ngrok answers browsers with a warning page (200, no CORS headers) unless
 * this header is sent. The server allows it in CORS.
 */
export const BASE_HEADERS: Record<string, string> = {
  Accept: "application/json",
  ...(NGROK_HOST.test(new URL(API_URL).hostname) && {
    "ngrok-skip-browser-warning": "true",
  }),
};

export const REQUEST_TIMEOUT_MS = 15_000;
export const ACCESS_TOKEN_MIN_TTL_MS = 30_000;
export const MAX_RETRIES = 2;
export const RETRY_BASE_DELAY_MS = 400;

export const HEADERS = {
  authorization: "Authorization",
  requestId: "X-Request-Id",
  turnstile: "X-Turnstile-Token",
} as const;

const subscriptionPath = (id: string) =>
  `/companies/${encodeURIComponent(id)}/subscription`;

export const ENDPOINTS = {
  auth: {
    register: "/auth/register",
    resendCode: "/auth/resend-code",
    forgotPassword: "/auth/forgot-password",
    resetPassword: "/auth/reset-password",
    me: "/auth/me",
    account: "/auth/account",
    sessions: "/auth/sessions",
    session: (id: string) => `/auth/sessions/${encodeURIComponent(id)}`,
    changePassword: "/auth/change-password",
    activity: "/auth/activity",
    passkeys: "/auth/passkeys",
    passkey: (id: string) => `/auth/passkeys/${encodeURIComponent(id)}`,
    mfa: "/auth/mfa",
    mfaAuthenticatorSetup: "/auth/mfa/authenticator/setup",
    mfaAuthenticatorEnable: "/auth/mfa/authenticator/enable",
    mfaEmailCode: "/auth/mfa/email/code",
    mfaEmailEnable: "/auth/mfa/email/enable",
    mfaAuthenticatorDisable: "/auth/mfa/authenticator/disable",
    mfaEmailDisable: "/auth/mfa/email/disable",
    mfaRecoveryCodes: "/auth/mfa/recovery-codes",
    linkedAccounts: "/auth/linked-accounts",
    linkedAccount: (provider: string) =>
      `/auth/linked-accounts/${encodeURIComponent(provider)}`,
    reauth: "/auth/reauth",
    reauthEmail: "/auth/reauth/email",
  },

  notifications: {
    marketing: "/notifications/marketing",
    list: "/notifications",
    unreadCount: "/notifications/unread-count",
    readAll: "/notifications/read-all",
    read: (id: string) => `/notifications/${encodeURIComponent(id)}/read`,
    item: (id: string) => `/notifications/${encodeURIComponent(id)}`,
    preferences: "/notifications/preferences",
  },
  companies: {
    list: "/companies",
    options: "/companies/options",
    item: (id: string) => `/companies/${encodeURIComponent(id)}`,
    establishments: (id: string) =>
      `/companies/${encodeURIComponent(id)}/establishments`,
    establishment: (id: string, establishmentId: string) =>
      `/companies/${encodeURIComponent(id)}/establishments/${encodeURIComponent(establishmentId)}`,
    auditLogs: (id: string) =>
      `/companies/${encodeURIComponent(id)}/audit-logs`,
    members: (id: string) => `/companies/${encodeURIComponent(id)}/members`,
    member: (id: string, memberId: string) =>
      `/companies/${encodeURIComponent(id)}/members/${encodeURIComponent(memberId)}`,
    invitations: (id: string) =>
      `/companies/${encodeURIComponent(id)}/invitations`,
    invitation: (id: string, invitationId: string) =>
      `/companies/${encodeURIComponent(id)}/invitations/${encodeURIComponent(invitationId)}`,
  },

  plans: {
    list: "/plans",
  },
  subscription: {
    item: subscriptionPath,
    quote: (id: string) => `${subscriptionPath(id)}/quote`,
    paymentOptions: (id: string) => `${subscriptionPath(id)}/payment-options`,
    predictProvider: (id: string) =>
      `${subscriptionPath(id)}/payment-options/predict`,
    checkout: (id: string) => `${subscriptionPath(id)}/checkout`,
    upgrade: (id: string) => `${subscriptionPath(id)}/upgrade`,
    plan: (id: string) => `${subscriptionPath(id)}/plan`,
    scheduledChange: (id: string) => `${subscriptionPath(id)}/scheduled-change`,
    cancel: (id: string) => `${subscriptionPath(id)}/cancel`,
    resume: (id: string) => `${subscriptionPath(id)}/resume`,
    invoices: (id: string) => `${subscriptionPath(id)}/invoices`,
    invoice: (id: string, invoiceId: string) =>
      `${subscriptionPath(id)}/invoices/${encodeURIComponent(invoiceId)}`,
    invoiceCheck: (id: string, invoiceId: string) =>
      `${subscriptionPath(id)}/invoices/${encodeURIComponent(invoiceId)}/check`,
    invoiceDocument: (
      id: string,
      invoiceId: string,
      which: "invoice" | "receipt",
    ) =>
      `${subscriptionPath(id)}/invoices/${encodeURIComponent(invoiceId)}/${which}.pdf`,
  },
} as const;
