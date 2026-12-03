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
  INVALID_CODE:
    "That code is wrong or has expired. Check the latest email or send a new code.",
  GOOGLE_AUTH_FAILED: "Google sign-in didn't work. Please try again.",
  GOOGLE_EMAIL_NOT_VERIFIED:
    "Verify your email with Google first, then try again.",
  GOOGLE_NOT_CONFIGURED: "Google sign-in isn't available right now.",
  TURNSTILE_REQUIRED: "We couldn't confirm you're human. Please try again.",
  TURNSTILE_FAILED: "We couldn't confirm you're human. Please try again.",
  TURNSTILE_NOT_CONFIGURED: "Sign-up isn't available right now.",
  MFA_TOKEN_INVALID: "This sign-in has expired. Please sign in again.",
};

export class AuthError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

export function messageFor(error: unknown): string {
  const code = error instanceof AuthError ? error.code : "UNKNOWN";
  if (AUTH_ERRORS[code]) return AUTH_ERRORS[code];
  if (code === "NOT_CONNECTED")
    return "This isn't connected to the server yet.";
  return "Something went wrong. Check your connection and try again.";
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
