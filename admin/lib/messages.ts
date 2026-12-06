import { isApiError, isCancelled, toApiError } from "@/lib/api";

/** Server error codes → what the admin reads. Same idea as the client's map. */
const MESSAGES: Record<string, string> = {
  // Sign-in
  INVALID_CREDENTIALS: "Wrong email or password.",
  EMAIL_NOT_VERIFIED: "This account's email isn't verified yet.",
  ACCOUNT_SUSPENDED: "This account is suspended.",
  TOO_MANY_REQUESTS: "Too many attempts. Wait a few minutes and try again.",
  INVALID_CODE: "That code is wrong or has expired. Check it and try again.",
  MFA_TOKEN_INVALID: "This sign-in has expired. Please sign in again.",
  PASSKEY_AUTH_FAILED:
    "That passkey didn't work. Try again or use your password.",
  PASSKEY_FAILED: "Your browser couldn't use a passkey here.",
  PASSKEY_UNSUPPORTED:
    "Passkeys don't work on this address. Use your authenticator app.",
  PASSKEYS_NOT_CONFIGURED: "Passkeys aren't available right now.",
  PASSKEY_VERIFICATION_FAILED: "That passkey didn't work. Try another way.",
  PASSKEY_NOT_FOUND: "That passkey isn't linked to your account.",
  INVALID_PASSWORD: "That password is incorrect.",
  SIGNED_OUT: "Your session ended. Sign in again.",
  MFA_METHOD_NOT_ENABLED: "That method isn't turned on for your account.",

  // Admin access, re-auth and approvals
  FORBIDDEN: "You don't have permission to do that.",
  STRONG_AUTH_REQUIRED:
    "Admin tools need a passkey or an authenticator code. Confirm it's you.",
  REAUTH_REQUIRED: "Confirm it's you before making this change.",
  APPROVAL_REQUIRED:
    "This approval doesn't match the change anymore. Try again.",
  APPROVAL_INVALID: "This approval has expired or was already used.",
  APPROVAL_METHOD_NOT_ALLOWED: "Approve with a passkey or your authenticator.",
  CANNOT_TARGET_SELF: "Use your own account settings for this.",
  LAST_ADMIN: "This is the last system admin. Make someone else admin first.",
  COMPANY_OWNER:
    "This person is the only owner of a business, so the account can't be deleted.",
  MFA_NOT_ENABLED: "Two-factor sign-in is already off for this user.",

  // Messaging
  MARKETING_NOT_CONFIGURED:
    "Marketing email isn't set up on the server (see its MARKETING_* settings).",

  // Plans and rates
  PLAN_KEY_EXISTS: "A plan with this key already exists.",
  EXCHANGE_RATE_CURRENCY: "This currency isn't used in this country.",

  // Payments
  PAYMENTS_NOT_CONFIGURED: "pawaPay isn't set up on the server.",
  PAWAPAY_UNAVAILABLE: "pawaPay isn't answering. Try again in a moment.",
  PAWAPAY_AUTH_FAILED: "pawaPay refused the platform API token.",
  PAWAPAY_REQUEST_REJECTED: "pawaPay refused the request.",
  PAWAPAY_BAD_RESPONSE: "pawaPay sent an answer Moyo couldn't read.",

  // Generic
  NOT_FOUND: "That item no longer exists. Refresh and try again.",
  VALIDATION_ERROR: "Some details aren't valid. Check them and try again.",
  NETWORK_ERROR:
    "Can't reach the Moyo API. Check the connection and NEXT_PUBLIC_API_URL.",
  TIMEOUT: "The API took too long to answer. Please try again.",
  EXTERNAL_SERVICE_ERROR:
    "A service Moyo depends on isn't answering. Try again in a moment.",
};

/** Codes whose server message is the most useful thing to show. */
const SERVER_WORDED = new Set(["CONFLICT", "BAD_REQUEST"]);

export function messageFor(error: unknown): string {
  const apiError = toApiError(error);
  if (apiError.code === "PASSKEY_WRONG_DOMAIN") {
    const { rpId, host } = (apiError.details ?? {}) as {
      rpId?: string | null;
      host?: string | null;
    };
    const here = host ? ` on ${host}` : " on this address";
    return rpId
      ? `Your passkeys belong to ${rpId}, so the browser won't use them${here}. Use your authenticator app or a backup code, or open the dashboard on ${rpId}.`
      : `The browser won't use your passkeys${here}. Use your authenticator app or a backup code.`;
  }
  if (MESSAGES[apiError.code]) {
    if (apiError.code === "VALIDATION_ERROR") {
      const first = Object.entries(apiError.fieldErrors)[0];
      if (first) return `${first[0]}: ${first[1]}`;
    }
    return MESSAGES[apiError.code];
  }
  if (SERVER_WORDED.has(apiError.code) && apiError.message)
    return apiError.message;
  if (apiError.status >= 500)
    return `The server had a problem${apiError.requestId ? ` (request ${apiError.requestId})` : ""}. Try again in a moment.`;
  // Admins see the server's wording for codes this map doesn't know yet.
  if (apiError.status >= 400 && apiError.message) return apiError.message;
  return "Something went wrong. Please try again.";
}

/** null for a cancelled prompt: nothing to show. */
export function errorText(error: unknown): string | null {
  return isCancelled(error) ? null : messageFor(error);
}

export function fieldErrors<K extends string>(
  error: unknown,
  fields: readonly K[],
): Partial<Record<K | "form", string>> {
  const result: Partial<Record<K | "form", string>> = {};
  if (isApiError(error, "VALIDATION_ERROR")) {
    const byField = error.fieldErrors;
    for (const field of fields) {
      if (byField[field]) result[field] = byField[field];
    }
    if (Object.keys(result).length > 0) return result;
  }
  const text = errorText(error);
  if (text) result.form = text;
  return result;
}
