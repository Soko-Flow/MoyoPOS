"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import {
  ArrowLeftIcon,
  EyeIcon,
  EyeOffIcon,
  FingerprintIcon,
  MailIcon,
} from "lucide-react";
import { OtpInput } from "@/components/admin/otp-input";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { authApi, isApiError } from "@/lib/api";
import { usePasskeys } from "@/lib/use-passkeys";
import type { MfaMethod, MfaPending } from "@/lib/api";
import { errorText } from "@/lib/messages";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const MFA_LABELS: Record<MfaMethod, string> = {
  AUTHENTICATOR_APP: "Use your authenticator app",
  EMAIL_OTP: "Email me a code",
  RECOVERY_CODE: "Use a backup code",
};

type Errors = { email?: string; password?: string; form?: string };

/** Email and password (or a passkey), then the 2FA step when it's on. */
export function SignInForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState<"password" | "passkey" | null>(null);
  const [mfa, setMfa] = useState<MfaPending | null>(null);
  const canPasskey = usePasskeys();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const next: Errors = {};
    if (!EMAIL.test(email.trim())) next.email = "Enter a valid email address.";
    if (!password) next.password = "Enter your password.";
    setErrors(next);
    if (next.email || next.password) return;

    setPending("password");
    try {
      const result = await authApi.login(email.trim(), password);
      if ("mfaRequired" in result) {
        setPassword("");
        setMfa(result);
      }
    } catch (err) {
      setErrors({ form: errorText(err) ?? undefined });
      if (isApiError(err, "INVALID_CREDENTIALS")) setPassword("");
    } finally {
      setPending(null);
    }
  }

  async function onPasskey() {
    setErrors({});
    setPending("passkey");
    try {
      await authApi.loginWithPasskey();
    } catch (err) {
      const text = errorText(err);
      if (text) setErrors({ form: text });
    } finally {
      setPending(null);
    }
  }

  if (mfa) {
    return <MfaStep pending={mfa} onBack={() => setMfa(null)} />;
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-lg font-semibold tracking-tight">
          Sign in to Moyo Admin
        </h1>
        <p className="text-xs text-muted-foreground">
          For Moyo system admins. Use the account you use in the Moyo app.
        </p>
      </div>

      <FieldGroup>
        {canPasskey ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => void onPasskey()}
              disabled={pending !== null}
            >
              {pending === "passkey" ? <Spinner /> : <FingerprintIcon />}
              Sign in with a passkey
            </Button>
            <FieldSeparator>or</FieldSeparator>
          </>
        ) : null}

        <Field data-invalid={!!errors.email}>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input
            id="email"
            type="email"
            autoComplete="username"
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={!!errors.email}
            disabled={pending !== null}
          />
          {errors.email ? <FieldError>{errors.email}</FieldError> : null}
        </Field>

        <Field data-invalid={!!errors.password}>
          <FieldLabel htmlFor="password">Password</FieldLabel>
          <InputGroup>
            <InputGroupInput
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={!!errors.password}
              disabled={pending !== null}
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton
                size="icon-xs"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? <EyeOffIcon /> : <EyeIcon />}
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          {errors.password ? <FieldError>{errors.password}</FieldError> : null}
        </Field>

        {errors.form ? <FieldError>{errors.form}</FieldError> : null}

        <Button type="submit" size="lg" disabled={pending !== null}>
          {pending === "password" ? <Spinner /> : null}
          Continue
        </Button>
      </FieldGroup>
    </form>
  );
}

function MfaStep({
  pending,
  onBack,
}: {
  pending: MfaPending;
  onBack: () => void;
}) {
  const methods = pending.methods;
  const [method, setMethod] = useState<MfaMethod>(methods[0]);
  const [code, setCode] = useState("");
  const [emailSent, setEmailSent] = useState(pending.emailCodeSent);
  const [busy, setBusy] = useState<"verify" | "email" | null>(null);
  const [error, setError] = useState<string | null>(null);

  function switchTo(next: MfaMethod) {
    setMethod(next);
    setCode("");
    setError(null);
  }

  async function sendEmail() {
    setBusy("email");
    setError(null);
    try {
      await authApi.sendMfaEmail(pending.mfaToken);
      setEmailSent(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const value = code.trim();
    if (!value) {
      setError("Enter the code.");
      return;
    }
    setBusy("verify");
    setError(null);
    try {
      await authApi.verifyMfa(pending.mfaToken, method, value);
    } catch (err) {
      setError(errorText(err));
      if (isApiError(err, "MFA_TOKEN_INVALID")) onBack();
      setBusy(null);
    }
  }

  const showOtp =
    method === "AUTHENTICATOR_APP" || (method === "EMAIL_OTP" && emailSent);

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <button
          type="button"
          onClick={onBack}
          className="mb-2 inline-flex w-fit items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon className="size-3.5" />
          Back
        </button>
        <h1 className="text-lg font-semibold tracking-tight">
          Two-step verification
        </h1>
        <p className="text-xs text-muted-foreground">
          {method === "AUTHENTICATOR_APP"
            ? "Enter the 6-digit code from your authenticator app."
            : method === "EMAIL_OTP"
              ? "We email a 6-digit code to your address."
              : "Enter one of your backup codes. Each works once."}
        </p>
      </div>

      <FieldGroup>
        {method === "EMAIL_OTP" && !emailSent ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => void sendEmail()}
            disabled={busy !== null}
          >
            {busy === "email" ? <Spinner /> : <MailIcon />}
            Email me a code
          </Button>
        ) : null}

        {showOtp ? (
          <Field data-invalid={!!error}>
            <FieldLabel htmlFor="mfa-code">Code</FieldLabel>
            <OtpInput
              id="mfa-code"
              value={code}
              onChange={setCode}
              disabled={busy !== null}
              invalid={!!error}
              pattern={REGEXP_ONLY_DIGITS}
            />
            {method === "EMAIL_OTP" ? (
              <FieldDescription>
                <button
                  type="button"
                  className="underline-offset-4 hover:underline"
                  onClick={() => void sendEmail()}
                  disabled={busy !== null}
                >
                  Send a new code
                </button>
              </FieldDescription>
            ) : null}
          </Field>
        ) : null}

        {method === "RECOVERY_CODE" ? (
          <Field data-invalid={!!error}>
            <FieldLabel htmlFor="mfa-recovery">Backup code</FieldLabel>
            <Input
              id="mfa-recovery"
              autoComplete="off"
              autoFocus
              spellCheck={false}
              maxLength={20}
              className="font-mono"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              aria-invalid={!!error}
              disabled={busy !== null}
            />
          </Field>
        ) : null}

        {error ? <FieldError>{error}</FieldError> : null}

        {method !== "EMAIL_OTP" || emailSent ? (
          <Button type="submit" size="lg" disabled={busy !== null}>
            {busy === "verify" ? <Spinner /> : null}
            Verify
          </Button>
        ) : null}

        {method === "EMAIL_OTP" ? (
          <FieldDescription>
            An email code signs you in, but admin tools still need a passkey or
            an authenticator code. You&apos;ll be asked for one next.
          </FieldDescription>
        ) : null}
      </FieldGroup>

      {methods.length > 1 ? (
        <div className="flex flex-wrap gap-x-4 gap-y-1.5 border-t pt-3">
          {methods
            .filter((m) => m !== method)
            .map((m) => (
              <button
                key={m}
                type="button"
                className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                onClick={() => switchTo(m)}
                disabled={busy !== null}
              >
                {MFA_LABELS[m]}
              </button>
            ))}
        </div>
      ) : null}
    </form>
  );
}
