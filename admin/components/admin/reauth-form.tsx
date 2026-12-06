"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { FingerprintIcon, MailIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { authApi, isApiError } from "@/lib/api";
import { usePasskeys } from "@/lib/use-passkeys";
import type { ReauthBody, ReauthMethod } from "@/lib/api";
import { errorText } from "@/lib/messages";
import { OtpInput } from "./otp-input";

type FormMethod = Exclude<ReauthMethod, "PASSKEY">;
type Pending = "verify" | "passkey" | "email" | null;

const ORDER: FormMethod[] = [
  "AUTHENTICATOR_APP",
  "PASSWORD",
  "EMAIL_OTP",
  "RECOVERY_CODE",
];

/** Re-auth methods that also make the session strong (sets mfaVerifiedAt). */
export const STRONG_METHODS: ReauthMethod[] = [
  "PASSKEY",
  "AUTHENTICATOR_APP",
  "RECOVERY_CODE",
];

const LABELS: Record<FormMethod, string> = {
  PASSWORD: "Use your password",
  AUTHENTICATOR_APP: "Use your authenticator app",
  EMAIL_OTP: "Email me a code",
  RECOVERY_CODE: "Use a backup code",
};

export function reauthMethodsFrom(details: unknown): ReauthMethod[] {
  const methods = (details as { methods?: unknown } | undefined)?.methods;
  return Array.isArray(methods)
    ? (methods.filter((m) => typeof m === "string") as ReauthMethod[])
    : ["EMAIL_OTP"];
}

/**
 * Confirms the admin with one of `methods` through POST /auth/reauth.
 * `footer` renders the buttons, so a dialog and a full page can share it.
 */
export function ReauthForm({
  methods,
  onDone,
  footer,
}: {
  methods: ReauthMethod[];
  onDone: () => void;
  footer: (state: { busy: boolean; canSubmit: boolean }) => ReactNode;
}) {
  const options = ORDER.filter((m) => methods.includes(m));
  const passkeys = usePasskeys();
  const [passkeyBlocked, setPasskeyBlocked] = useState(false);
  const hasPasskey = methods.includes("PASSKEY") && passkeys && !passkeyBlocked;

  const [method, setMethod] = useState<FormMethod | null>(options[0] ?? null);
  const [value, setValue] = useState("");
  const [emailSent, setEmailSent] = useState(false);
  const [pending, setPending] = useState<Pending>(null);
  const [error, setError] = useState<string | null>(null);
  const closed = useRef(false);

  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);

  function switchTo(next: FormMethod) {
    setMethod(next);
    setValue("");
    setError(null);
  }

  async function step(kind: Pending, run: () => Promise<unknown>) {
    setPending(kind);
    setError(null);
    try {
      await run();
      return true;
    } catch (err) {
      if (!closed.current) setError(errorText(err));
      return false;
    } finally {
      if (!closed.current) setPending(null);
    }
  }

  async function sendEmail() {
    if (await step("email", () => authApi.sendReauthEmail()))
      setEmailSent(true);
  }

  async function confirmWithPasskey() {
    setPending("passkey");
    setError(null);
    try {
      await authApi.reauthWithPasskey();
      if (!closed.current) onDone();
    } catch (err) {
      if (closed.current) return;
      setError(errorText(err));
      // Trying again can't work on this address: hide the button.
      if (isApiError(err, "PASSKEY_WRONG_DOMAIN")) setPasskeyBlocked(true);
    } finally {
      if (!closed.current) setPending(null);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!method || pending) return;
    const input = value.trim();
    if (!input) {
      setError(
        method === "PASSWORD" ? "Enter your password." : "Enter the code.",
      );
      return;
    }
    const body: ReauthBody =
      method === "PASSWORD"
        ? { method, password: value }
        : { method, code: input };
    if (await step("verify", () => authApi.reauth(body))) onDone();
  }

  const busy = pending !== null;
  const showOtp =
    method === "AUTHENTICATOR_APP" || (method === "EMAIL_OTP" && emailSent);
  const canSubmit = method !== null && (method !== "EMAIL_OTP" || emailSent);

  return (
    <form noValidate onSubmit={onSubmit} className="flex min-h-0 flex-col">
      <div className="flex flex-col gap-4 p-4">
        <FieldGroup>
          {hasPasskey ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => void confirmWithPasskey()}
              disabled={busy}
            >
              {pending === "passkey" ? <Spinner /> : <FingerprintIcon />}
              Use a passkey
            </Button>
          ) : null}

          {method === "PASSWORD" ? (
            <Field data-invalid={!!error}>
              <FieldLabel htmlFor="reauth-password">Password</FieldLabel>
              <Input
                id="reauth-password"
                type="password"
                autoComplete="current-password"
                autoFocus
                maxLength={128}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                aria-invalid={!!error}
                disabled={busy}
              />
            </Field>
          ) : null}

          {method === "EMAIL_OTP" && !emailSent ? (
            <Field>
              <FieldDescription>
                We&apos;ll email you a 6-digit code to confirm it&apos;s you.
              </FieldDescription>
              <Button
                type="button"
                variant="outline"
                onClick={() => void sendEmail()}
                disabled={busy}
              >
                {pending === "email" ? <Spinner /> : <MailIcon />}
                Email me a code
              </Button>
            </Field>
          ) : null}

          {showOtp ? (
            <Field data-invalid={!!error}>
              <FieldLabel htmlFor="reauth-code">
                {method === "EMAIL_OTP"
                  ? "Code from your email"
                  : "Code from your authenticator app"}
              </FieldLabel>
              <OtpInput
                id="reauth-code"
                value={value}
                onChange={setValue}
                disabled={busy}
                invalid={!!error}
                pattern={REGEXP_ONLY_DIGITS}
              />
            </Field>
          ) : null}

          {method === "RECOVERY_CODE" ? (
            <Field data-invalid={!!error}>
              <FieldLabel htmlFor="reauth-recovery">Backup code</FieldLabel>
              <Input
                id="reauth-recovery"
                autoComplete="off"
                autoFocus
                spellCheck={false}
                maxLength={20}
                className="font-mono"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                aria-invalid={!!error}
                disabled={busy}
              />
            </Field>
          ) : null}

          {error ? <FieldError>{error}</FieldError> : null}
          {!method && !hasPasskey ? (
            <FieldDescription>
              {passkeyBlocked
                ? "Your account has no other way to confirm here. Add an authenticator app in the Moyo app (Settings → Security); it also gives you backup codes. Then sign out and sign in again with the code."
                : "None of your sign-in methods works here. Add a passkey or an authenticator app in the Moyo app (Settings → Security) first."}
            </FieldDescription>
          ) : null}
        </FieldGroup>

        {options.length > 1 ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t pt-3">
            {options
              .filter((m) => m !== method)
              .map((m) => (
                <button
                  key={m}
                  type="button"
                  className="text-xs text-muted-foreground underline-offset-4 enabled:hover:text-foreground enabled:hover:underline disabled:opacity-60"
                  onClick={() => switchTo(m)}
                  disabled={busy}
                >
                  {LABELS[m]}
                </button>
              ))}
          </div>
        ) : null}
      </div>
      {footer({ busy, canSubmit })}
    </form>
  );
}
