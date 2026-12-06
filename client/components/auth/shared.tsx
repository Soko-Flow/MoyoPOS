import { authApi, isApiError, toApiError } from "@/lib/api";

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const PASSWORD_MIN = 15;
export const PASSWORD_MAX = 128;

export const ENTER =
  "animate-in fade-in slide-in-from-bottom-2 duration-300 ease-out motion-reduce:animate-none";

const AUTH_ERRORS: Record<string, string> = {
  INVALID_CREDENTIALS: "Wrong email or password.",
  EMAIL_NOT_VERIFIED:
    "Your email isn't verified yet. We've sent you a new code.",
  ACCOUNT_SUSPENDED: "This account is suspended. Contact support for help.",
  TOO_MANY_REQUESTS: "Too many attempts. Wait a few minutes and try again.",
  INVALID_CODE: "That code is wrong or has expired. Check it and try again.",
  MFA_TOKEN_INVALID: "This sign-in has expired. Please sign in again.",
  GOOGLE_AUTH_FAILED: "Google sign-in didn't work. Please try again.",
  GOOGLE_EMAIL_NOT_VERIFIED:
    "Verify your email with Google first, then try again.",
  GOOGLE_NOT_CONFIGURED: "Google sign-in isn't available right now.",
  PASSKEY_AUTH_FAILED:
    "That passkey didn't work. Try again or use another way to sign in.",
  PASSKEY_FAILED:
    "Your browser couldn't use a passkey. Try again or use another way to sign in.",
  PASSKEY_EXISTS: "This passkey is already added.",
  PASSKEY_LIMIT: "You've reached the passkey limit. Remove one first.",
  TURNSTILE_TIMEOUT: "The human check took too long. Please try again.",
  PASSKEY_REGISTRATION_FAILED:
    "The passkey couldn't be added. Please try again.",
  PASSKEYS_NOT_CONFIGURED: "Passkeys aren't available right now.",
  REAUTH_REQUIRED:
    "For your security, sign in again before making this change.",
  BROWSER_TIMEOUT: "The browser step took too long. Please try again.",
  BROWSER_OPEN_FAILED: "Moyo couldn't open your browser.",
  TURNSTILE_REQUIRED: "We couldn't confirm you're human. Please try again.",
  TURNSTILE_FAILED: "We couldn't confirm you're human. Please try again.",
  TURNSTILE_NOT_CONFIGURED:
    "The human check isn't available right now. Try again later.",
  INVALID_PASSWORD: "That password is incorrect.",
  PASSWORD_UNCHANGED: "Choose a password you haven't just used.",
  PASSKEY_VERIFICATION_FAILED: "That passkey didn't work. Try another way.",
  PASSKEY_NOT_FOUND: "That passkey isn't linked to your account.",
  MFA_ALREADY_ENABLED: "This method is already turned on.",
  MFA_SETUP_REQUIRED: "Your setup expired. Close this and start again.",
  MFA_METHOD_NOT_ENABLED: "That method isn't turned on for your account.",
  MFA_NOT_ENABLED: "Turn on two-factor authentication first.",
  OAUTH_ALREADY_LINKED: "This Google account is already linked.",
  OAUTH_ACCOUNT_IN_USE:
    "This Google account is linked to another Moyo account.",
  OAUTH_PROVIDER_LINKED: "A Google account is already linked. Unlink it first.",
  LAST_SIGN_IN_METHOD:
    "Add a password or passkey first, so you can still sign in.",
  NOT_FOUND: "That item no longer exists. Refresh and try again.",
  LAST_ADMIN: "You're the last system admin. Make someone else an admin first.",
  FORBIDDEN: "You don't have permission to do that.",
  COMPANY_NOT_FOUND: "This business doesn't exist or you're not a member.",
  COMPANY_SUSPENDED: "This business is suspended. Contact support for help.",
  COMPANY_OWNER:
    "You're the only owner of a business, so your profile can't be deleted yet.",
  ESTABLISHMENT_EXISTS: "A location with this name already exists.",
  ESTABLISHMENT_NOT_FOUND: "That location no longer exists. Refresh the page.",
  INVITATION_INVALID:
    "This invitation link is no longer valid. Ask the business to send a new one.",
  ACCOUNT_EXISTS:
    "You already have a Moyo account with this email. Sign in to accept.",
  INVITATION_EMAIL_MISMATCH:
    "This invitation was sent to another email address. Sign in with that one.",
  MEMBER_EXISTS: "This person is already part of the team.",
  MEMBER_NOT_FOUND: "This team member no longer exists. Refresh the page.",
  INVITATION_NOT_FOUND: "This invitation no longer exists. Refresh the page.",
  INVITATION_LIMIT:
    "This business has too many pending invitations. Cancel some first.",
  INVITATION_RECENTLY_SENT:
    "The invitation was just sent. Wait a minute before sending it again.",
  ROLE_NOT_ALLOWED: "You can't give or change this role.",
  LAST_OWNER: "A business needs at least one owner.",
  CANNOT_TARGET_SELF: "You can't change your own membership here.",
  SIGNED_OUT: "Your session ended. Sign in again.",
  VALIDATION_ERROR: "Some details aren't valid. Check them and try again.",
  NETWORK_ERROR:
    "Can't reach Moyo. Check your internet connection and try again.",
  TIMEOUT: "Moyo took too long to answer. Please try again.",
  EXTERNAL_SERVICE_ERROR:
    "A service Moyo depends on isn't answering. Try again in a moment.",
  DESKTOP_ONLY: "Sign-in only works in the Moyo desktop app.",
  SUBSCRIPTION_READ_ONLY:
    "This business is read-only until its plan is paid. Go to Billing to pay.",
  PLAN_FEATURE_UNAVAILABLE:
    "Your plan doesn't include this. Upgrade to use it.",
  PLAN_TOO_SMALL:
    "Your business uses more than that plan allows. Remove some locations or team members first.",
  EXCHANGE_RATE_MISSING:
    "Paying in your currency isn't available yet. Contact support.",
  SUBSCRIPTION_NOT_DUE: "You can renew in the last 30 days of your plan.",
  SUBSCRIPTION_PAYMENT_PENDING: "A payment is already waiting for approval.",
  IDEMPOTENCY_KEY_REUSED: "This payment was already sent. Refresh the page.",
  UPGRADE_REQUIRES_PAYMENT: "Pay for your current plan before upgrading.",
  UPGRADE_NOT_AVAILABLE:
    "You can't upgrade right now. Pay for a period with the new plan instead.",
  NOT_AN_UPGRADE:
    "That plan isn't an upgrade. Switch to it at your next renewal instead.",
  PLAN_IS_FREE: "This plan is free, so there's nothing to pay.",
  PLAN_REQUIRED: "Choose a plan first.",
  PLAN_NOT_FOUND: "This plan is no longer available.",
  BILLING_CYCLE_UNAVAILABLE: "This plan can't be paid yearly.",
  PLAN_CHANGE_SCHEDULED: "A plan change is already scheduled. Cancel it first.",
  PLAN_UNCHANGED: "You're already on this plan.",
  PLAN_CHANGE_PAID:
    "The next plan is already paid for, so it can't be cancelled.",
  NO_SCHEDULED_CHANGE: "There's no plan change to cancel.",
  PAYMENT_REQUIRED: "Pay for a plan first.",
  SUBSCRIPTION_NOT_RUNNING:
    "This plan isn't running. Pay for a period to restart it.",
  ALREADY_CANCELED: "Renewal is already off.",
  NOT_CANCELED: "Renewal is already on.",
  SUBSCRIPTION_NOT_FOUND: "This business has no plan yet.",
  SUBSCRIPTION_REQUIRED: "Choose a plan for this business first.",
  SUBSCRIPTION_EXISTS:
    "This business already has a plan. Change it from Billing.",
  COMPANY_LIMIT:
    "Your account already has a business. One per account for now.",
  INVOICE_NOT_FOUND: "That invoice no longer exists. Refresh the page.",
  INVOICE_NOT_PAID: "This invoice hasn't been paid yet.",
  BILLING_NOT_CONFIGURED: "Invoices can't be downloaded right now.",
  DOWNLOAD_FAILED: "The download failed. Please try again.",
  PAYMENTS_NOT_CONFIGURED: "Mobile money payments aren't available right now.",
  PAWAPAY_UNAVAILABLE:
    "The mobile money service isn't answering. Try again in a moment.",
  PAWAPAY_REQUEST_REJECTED:
    "The mobile money provider refused this payment. Check the number.",
  PAYMENT_PROVIDER_UNKNOWN:
    "We couldn't tell the mobile money provider from this number.",
  PAYMENT_AMOUNT_OUT_OF_RANGE:
    "This amount is outside what your mobile money provider allows.",
  PAYMENT_AMOUNT_DECIMALS:
    "This provider only takes whole amounts in your currency.",
  PAYMENT_PROVIDER_UNAVAILABLE:
    "This provider can't take this payment. Choose another one.",
  PAYMENT_PROVIDER_CLOSED:
    "This provider isn't taking payments right now. Choose another one or try again later.",
};

export function messageFor(error: unknown): string {
  const apiError = toApiError(error);
  if (AUTH_ERRORS[apiError.code]) return AUTH_ERRORS[apiError.code];
  if (apiError.code === "PLAN_LIMIT_REACHED") return apiError.message;
  if (apiError.status >= 500)
    return "Moyo is having trouble right now. Try again in a moment.";
  return "Something went wrong. Please try again.";
}

export function isCancelled(error: unknown): boolean {
  return isApiError(error, "BROWSER_CANCELLED");
}

export function errorsFor<K extends string>(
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
  result.form = messageFor(error);
  return result;
}

export function BrowserWaitHint() {
  return (
    <p className="text-center text-sm text-muted-foreground">
      Finish in your browser, then come back here.{" "}
      <button
        type="button"
        className="text-foreground underline-offset-4 hover:underline"
        onClick={() => void authApi.cancelBrowserFlow().catch(() => undefined)}
      >
        Cancel
      </button>
    </p>
  );
}

export function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-4">
      <path
        fill="#4285F4"
        d="M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.63h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.8z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.94-2.9l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.72-4.95H1.27v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.3A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.38-2.3V6.6H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.4l4.01-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.6 4.59 1.8l3.44-3.44A11.5 11.5 0 0 0 12 0 12 12 0 0 0 1.27 6.6l4.01 3.1C6.22 6.86 8.87 4.75 12 4.75z"
      />
    </svg>
  );
}
