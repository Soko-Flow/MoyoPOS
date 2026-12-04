"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { errorsFor, messageFor } from "@/components/auth/shared";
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
import type { MfaMethod } from "@/lib/api/types";
import {
  webSendMfaEmail,
  webSignIn,
  webVerifyMfa,
  type WebSignInResult,
} from "@/lib/web/session";
import { PasswordInput } from "./fields";

const METHOD_LABELS: Record<MfaMethod, string> = {
  AUTHENTICATOR_APP: "Authenticator app",
  EMAIL_OTP: "Email code",
  RECOVERY_CODE: "Backup code",
};

type Mfa = Extract<WebSignInResult, { status: "mfaRequired" }>;

/**
 * Email and password sign-in for the website, with the 2FA step when the
 * account has it. `fixedEmail` locks the address (the invitation page).
 */
export function SignInForm({
  fixedEmail,
  onSignedIn,
}: {
  fixedEmail?: string;
  onSignedIn: () => void;
}) {
  const [email, setEmail] = useState(fixedEmail ?? "");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [pending, setPending] = useState(false);
  const [mfa, setMfa] = useState<Mfa | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password"));
    const next: Record<string, string> = {};
    if (!email.trim()) next.email = "Enter your email.";
    if (!password) next.password = "Enter your password.";
    setErrors(next);
    if (Object.keys(next).length) return;

    setPending(true);
    try {
      const result = await webSignIn(email.trim(), password);
      if (result.status === "mfaRequired") setMfa(result);
      else onSignedIn();
    } catch (error) {
      setErrors(errorsFor(error, ["email", "password"] as const));
    } finally {
      setPending(false);
    }
  }

  if (mfa) {
    return (
      <MfaStep mfa={mfa} onBack={() => setMfa(null)} onSignedIn={onSignedIn} />
    );
  }

  return (
    <form noValidate onSubmit={onSubmit}>
      <FieldGroup>
        <Field data-invalid={!!errors.email}>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input
            id="email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            readOnly={Boolean(fixedEmail)}
            className={
              fixedEmail ? "bg-muted/50 text-muted-foreground" : undefined
            }
            aria-invalid={!!errors.email}
            autoFocus={!fixedEmail}
          />
          <FieldError>{errors.email}</FieldError>
        </Field>
        <Field data-invalid={!!errors.password}>
          <div className="flex items-center justify-between">
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <Link
              href="/staff/forgot-password/"
              className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <PasswordInput
            id="password"
            name="password"
            autoComplete="current-password"
            autoFocus={Boolean(fixedEmail)}
            aria-invalid={!!errors.password}
            disabled={pending}
          />
          <FieldError>{errors.password}</FieldError>
        </Field>
        {errors.form ? <FieldError>{errors.form}</FieldError> : null}
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <Spinner /> : null}
          Sign in
        </Button>
      </FieldGroup>
    </form>
  );
}

function MfaStep({
  mfa,
  onBack,
  onSignedIn,
}: {
  mfa: Mfa;
  onBack: () => void;
  onSignedIn: () => void;
}) {
  const methods = mfa.methods.length ? mfa.methods : (["EMAIL_OTP"] as const);
  const [method, setMethod] = useState<MfaMethod>(
    mfa.emailCodeSent ? "EMAIL_OTP" : methods[0],
  );
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [emailSent, setEmailSent] = useState(mfa.emailCodeSent);

  async function sendEmail() {
    setError(null);
    try {
      await webSendMfaEmail(mfa.mfaToken);
      setEmailSent(true);
    } catch (err) {
      setError(messageFor(err));
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!code.trim()) {
      setError("Enter the code.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const result = await webVerifyMfa(mfa.mfaToken, method, code.trim());
      if (result.status === "signedIn") onSignedIn();
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form noValidate onSubmit={onSubmit}>
      <FieldGroup>
        <p className="text-sm text-muted-foreground">
          Your account has two-step verification. Enter a code to finish signing
          in.
        </p>
        {methods.length > 1 ? (
          <div className="flex flex-wrap gap-2" role="radiogroup">
            {methods.map((m) => (
              <Button
                key={m}
                type="button"
                size="sm"
                variant={m === method ? "default" : "outline"}
                role="radio"
                aria-checked={m === method}
                onClick={() => {
                  setMethod(m);
                  setCode("");
                  setError(null);
                }}
              >
                {METHOD_LABELS[m]}
              </Button>
            ))}
          </div>
        ) : null}
        <Field data-invalid={!!error}>
          <FieldLabel htmlFor="code">{METHOD_LABELS[method]}</FieldLabel>
          <Input
            id="code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            inputMode={method === "RECOVERY_CODE" ? "text" : "numeric"}
            autoComplete="one-time-code"
            autoFocus
            aria-invalid={!!error}
          />
          {method === "EMAIL_OTP" ? (
            <FieldDescription>
              {emailSent ? "We sent a code to your email. " : null}
              <button
                type="button"
                className="text-foreground underline-offset-4 hover:underline"
                onClick={() => void sendEmail()}
              >
                {emailSent ? "Send another" : "Send me a code"}
              </button>
            </FieldDescription>
          ) : null}
          <FieldError>{error}</FieldError>
        </Field>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onBack}>
            Back
          </Button>
          <Button type="submit" className="flex-1" disabled={pending}>
            {pending ? <Spinner /> : null}
            Verify
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
