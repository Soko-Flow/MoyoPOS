"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import {
  FingerprintIcon,
  MailIcon,
} from "lucide-react";
import {
  BrowserWaitHint,
  isCancelled,
  messageFor,
} from "@/components/auth/shared";
import { Button } from "@/components/ui/button";
import {
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import { Spinner } from "@/components/ui/spinner";
import { authApi, isApiError } from "@/lib/api";
import type { ApiError, ReauthBody, ReauthMethod } from "@/lib/api";

type FormMethod = Exclude<ReauthMethod, "PASSKEY">;
type Pending = "verify" | "passkey" | "email" | null;

const ORDER: FormMethod[] = [
  "PASSWORD",
  "AUTHENTICATOR_APP",
  "EMAIL_OTP",
  "RECOVERY_CODE",
];

const LABELS: Record<FormMethod, string> = {
  PASSWORD: "Use your password",
  AUTHENTICATOR_APP: "Use your authenticator app",
  EMAIL_OTP: "Email me a code",
  RECOVERY_CODE: "Use a backup code",
};

const SLOT = "h-11 w-auto min-w-0 flex-1 text-base";

export function needsReauth(error: unknown): error is ApiError {
  return isApiError(error, "REAUTH_REQUIRED");
}

export function reauthMethodsFrom(error: ApiError): ReauthMethod[] {
  const methods = (error.details as { methods?: unknown } | undefined)
    ?.methods;
  return Array.isArray(methods)
    ? (methods.filter((m) => typeof m === "string") as ReauthMethod[])
    : ["EMAIL_OTP"];
}

export function ReauthForm({
  methods,
  onDone,
  onCancel,
}: {
  methods: ReauthMethod[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const options = ORDER.filter((m) => methods.includes(m));
  const hasPasskey = methods.includes("PASSKEY");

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

  function cancel() {
    closed.current = true;
    onCancel();
  }

  function switchTo(next: FormMethod) {
    setMethod(next);
    setValue("");
    setError(null);
  }

  async function sendEmail() {
    setPending("email");
    setError(null);
    try {
      await authApi.sendReauthEmailCode();
      if (!closed.current) setEmailSent(true);
    } catch (err) {
      if (!closed.current) setError(messageFor(err));
    } finally {
      if (!closed.current) setPending(null);
    }
  }

  async function confirmWithPasskey() {
    setPending("passkey");
    setError(null);
    try {
      await authApi.reauthWithPasskey();
      if (!closed.current) onDone();
    } catch (err) {
      if (!closed.current && !isCancelled(err)) setError(messageFor(err));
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

    setPending("verify");
    setError(null);
    try {
      await authApi.reauth(body);
      if (closed.current) return;
      setValue("");
      onDone();
    } catch (err) {
      if (!closed.current) setError(messageFor(err));
    } finally {
      if (!closed.current) setPending(null);
    }
  }

  const busy = pending !== null;
  const showCode =
    method === "AUTHENTICATOR_APP" || (method === "EMAIL_OTP" && emailSent);

  const canSubmit = method !== null && (method !== "EMAIL_OTP" || emailSent);

  return (
    <form noValidate onSubmit={onSubmit} className="flex min-h-0 flex-col">
      <DialogHeader>
        <DialogTitle>Confirm it&apos;s you</DialogTitle>
        <DialogDescription>
          For your security, confirm your identity before making this change.
        </DialogDescription>
      </DialogHeader>

      <DialogBody>
        <FieldGroup>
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

          {showCode ? (
            <Field data-invalid={!!error}>
              <FieldLabel htmlFor="reauth-code">
                {method === "EMAIL_OTP"
                  ? "Code from your email"
                  : "Code from your authenticator app"}
              </FieldLabel>
              <InputOTP
                id="reauth-code"
                maxLength={6}
                pattern={REGEXP_ONLY_DIGITS}
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                value={value}
                onChange={setValue}
                disabled={busy}
                containerClassName="w-full"
              >
                <InputOTPGroup className="flex-1">
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <InputOTPSlot
                      key={i}
                      index={i}
                      aria-invalid={!!error}
                      className={SLOT}
                    />
                  ))}
                </InputOTPGroup>
              </InputOTP>
              {method === "EMAIL_OTP" ? (
                <button
                  type="button"
                  className="self-start text-xs text-muted-foreground underline-offset-4 enabled:hover:text-foreground enabled:hover:underline disabled:opacity-60"
                  onClick={() => void sendEmail()}
                  disabled={busy}
                >
                  Send a new code
                </button>
              ) : null}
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
          {pending === "passkey" ? <BrowserWaitHint /> : null}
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
      </DialogBody>

      <DialogFooter>
        <Button
          type="button"
          variant="ghost"
          onClick={cancel}
          disabled={pending === "verify"}
        >
          Cancel
        </Button>
        {canSubmit ? (
          <Button type="submit" disabled={busy}>
            {pending === "verify" ? <Spinner /> : null}
            Confirm
          </Button>
        ) : null}
      </DialogFooter>
    </form>
  );
}
