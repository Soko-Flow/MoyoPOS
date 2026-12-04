"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { MailIcon } from "lucide-react";
import { messageFor } from "@/components/auth/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import { Spinner } from "@/components/ui/spinner";
import { authApi } from "@/lib/api";
import type { ReauthMethod } from "@/lib/api";
import { RecoveryCodes } from "./recovery-codes";
import { needsReauth, ReauthForm, reauthMethodsFrom } from "./reauth-form";

type Step =
  | { kind: "send" }
  | { kind: "code" }
  | { kind: "reauth"; methods: ReauthMethod[] }
  | { kind: "codes"; codes: string[] };

const SLOT = "h-11 w-auto min-w-0 flex-1 text-base";
const RESEND_SECONDS = 60;

export function EmailMfaDialog({
  open,
  email,
  onOpenChange,
  onEnabled,
}: {
  open: boolean;
  email?: string;
  onOpenChange: (open: boolean) => void;
  onEnabled: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => onOpenChange(next)}>
      <DialogContent>
        {open ? (
          <EmailMfaFlow
            email={email}
            onClose={() => onOpenChange(false)}
            onEnabled={onEnabled}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function EmailMfaFlow({
  email,
  onClose,
  onEnabled,
}: {
  email?: string;
  onClose: () => void;
  onEnabled: () => void;
}) {
  const [step, setStep] = useState<Step>({ kind: "send" });
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<"send" | "enable" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sentAt, setSentAt] = useState(0);
  const [now, setNow] = useState(0);

  const cooldown = Math.max(
    0,
    RESEND_SECONDS - Math.floor((now - sentAt) / 1000),
  );

  async function sendCode() {
    setPending("send");
    setError(null);
    try {
      await authApi.sendMfaSetupEmailCode();
      const at = Date.now();
      setSentAt(at);
      setNow(at);
      setCode("");
      setStep({ kind: "code" });
      const timer = setInterval(() => {
        const t = Date.now();
        setNow(t);
        if (t - at >= RESEND_SECONDS * 1000) clearInterval(timer);
      }, 1000);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(null);
    }
  }

  async function enable(value: string) {
    setPending("enable");
    setError(null);
    try {
      const result = await authApi.enableEmailMfa(value);
      onEnabled();
      if (result.recoveryCodes?.length)
        setStep({ kind: "codes", codes: result.recoveryCodes });
      else onClose();
    } catch (err) {
      if (needsReauth(err)) {
        setStep({ kind: "reauth", methods: reauthMethodsFrom(err) });
      } else {
        setCode("");
        setError(messageFor(err));
        setStep({ kind: "code" });
      }
    } finally {
      setPending(null);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (code.length !== 6) {
      setError("Enter the 6-digit code from your email.");
      return;
    }
    void enable(code);
  }

  if (step.kind === "reauth") {
    return (
      <ReauthForm
        methods={step.methods}
        onCancel={onClose}
        onDone={() => {
          setStep({ kind: "code" });
          void enable(code);
        }}
      />
    );
  }

  const header = (
    <DialogHeader>
      <DialogTitle>
        {step.kind === "codes" ? "Save your backup codes" : "Turn on email codes"}
      </DialogTitle>
      {step.kind !== "codes" ? (
        <DialogDescription>
          {step.kind === "send"
            ? "When you sign in, we'll email you a 6-digit code to confirm it's you."
            : `Enter the 6-digit code we sent to ${email ?? "your email"}.`}
        </DialogDescription>
      ) : null}
    </DialogHeader>
  );

  if (step.kind === "codes") {
    return (
      <>
        {header}
        <RecoveryCodes codes={step.codes} onDone={onClose} />
      </>
    );
  }

  if (step.kind === "send") {
    return (
      <>
        {header}
        <DialogBody>
          <p className="text-xs text-muted-foreground">
            We&apos;ll send the code to{" "}
            <span className="font-medium text-foreground">
              {email ?? "your email"}
            </span>
            .
          </p>
          {error ? <FieldError>{error}</FieldError> : null}
        </DialogBody>
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            onClick={onClose}
            disabled={pending !== null}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => void sendCode()}
            disabled={pending !== null}
          >
            {pending === "send" ? <Spinner /> : <MailIcon />}
            Send code
          </Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex min-h-0 flex-col">
      {header}
      <DialogBody>
        <Field data-invalid={!!error}>
          <FieldLabel htmlFor="email-mfa-code">Code</FieldLabel>
          <InputOTP
            id="email-mfa-code"
            maxLength={6}
            pattern={REGEXP_ONLY_DIGITS}
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            value={code}
            onChange={setCode}
            disabled={pending !== null}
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
          {error ? <FieldError>{error}</FieldError> : null}
          <button
            type="button"
            className="self-start text-xs text-muted-foreground underline-offset-4 enabled:hover:text-foreground enabled:hover:underline disabled:opacity-60"
            onClick={() => void sendCode()}
            disabled={pending !== null || cooldown > 0}
          >
            {cooldown > 0 ? `Send a new code in ${cooldown}s` : "Send a new code"}
          </button>
        </Field>
      </DialogBody>
      <DialogFooter>
        <Button
          type="button"
          variant="ghost"
          onClick={onClose}
          disabled={pending !== null}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={pending !== null}>
          {pending === "enable" ? <Spinner /> : null}
          Turn on
        </Button>
      </DialogFooter>
    </form>
  );
}
