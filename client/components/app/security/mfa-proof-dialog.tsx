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
import { authApi } from "@/lib/api";
import type { MfaMethod, MfaProof, MfaStatus } from "@/lib/api";
import { RecoveryCodes } from "./recovery-codes";

export type ProofAction = "disable-app" | "disable-email" | "recovery-codes";

const COPY: Record<
  ProofAction,
  { title: string; description: string; submit: string; destructive: boolean }
> = {
  "disable-app": {
    title: "Turn off authenticator app",
    description:
      "You won't be asked for a code from your app when you sign in. Confirm with a code to continue.",
    submit: "Turn off",
    destructive: true,
  },
  "disable-email": {
    title: "Turn off email codes",
    description:
      "You won't be able to use email codes to sign in. Confirm with a code to continue.",
    submit: "Turn off",
    destructive: true,
  },
  "recovery-codes": {
    title: "Generate new backup codes",
    description:
      "Your old backup codes will stop working. Confirm with a code to continue.",
    submit: "Generate codes",
    destructive: false,
  },
};

const LABELS: Record<MfaMethod, string> = {
  AUTHENTICATOR_APP: "Use your authenticator app",
  EMAIL_OTP: "Email me a code",
  RECOVERY_CODE: "Use a backup code",
};

const SLOT = "h-11 w-auto min-w-0 flex-1 text-base";

function proofMethods(status: MfaStatus): MfaMethod[] {
  const methods: MfaMethod[] = [];
  if (status.authenticatorApp.enabled) methods.push("AUTHENTICATOR_APP");
  if (status.email.enabled) methods.push("EMAIL_OTP");
  if (status.recoveryCodesRemaining > 0) methods.push("RECOVERY_CODE");
  return methods;
}

export function MfaProofDialog({
  action,
  status,
  email,
  onOpenChange,
  onChanged,
}: {
  action: ProofAction | null;
  status: MfaStatus | null;
  email?: string;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
}) {
  return (
    <Dialog open={action !== null} onOpenChange={(next) => onOpenChange(next)}>
      <DialogContent>
        {action && status ? (
          <ProofFlow
            action={action}
            methods={proofMethods(status)}
            email={email}
            onClose={() => onOpenChange(false)}
            onChanged={onChanged}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ProofFlow({
  action,
  methods,
  email,
  onClose,
  onChanged,
}: {
  action: ProofAction;
  methods: MfaMethod[];
  email?: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const copy = COPY[action];
  const [method, setMethod] = useState<MfaMethod | null>(methods[0] ?? null);
  const [code, setCode] = useState("");
  const [emailSent, setEmailSent] = useState(false);
  const [pending, setPending] = useState<"send" | "submit" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);

  function switchTo(next: MfaMethod) {
    setMethod(next);
    setCode("");
    setError(null);
  }

  async function sendEmail() {
    setPending("send");
    setError(null);
    try {
      await authApi.sendMfaSetupEmailCode();
      setEmailSent(true);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setPending(null);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!method || pending) return;
    const value = code.trim();
    if (!value) {
      setError("Enter the code.");
      return;
    }

    const proof: MfaProof = { method, code: value };
    setPending("submit");
    setError(null);
    try {
      if (action === "disable-app") {
        await authApi.disableAuthenticator(proof);
        onChanged();
        onClose();
      } else if (action === "disable-email") {
        await authApi.disableEmailMfa(proof);
        onChanged();
        onClose();
      } else {
        const result = await authApi.regenerateRecoveryCodes(proof);
        onChanged();
        setCodes(result.recoveryCodes);
      }
    } catch (err) {
      setCode("");
      setError(messageFor(err));
    } finally {
      setPending(null);
    }
  }

  if (codes) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>Save your new backup codes</DialogTitle>
        </DialogHeader>
        <RecoveryCodes codes={codes} onDone={onClose} />
      </>
    );
  }

  const busy = pending !== null;
  const showOtp =
    method === "AUTHENTICATOR_APP" || (method === "EMAIL_OTP" && emailSent);
  const canSubmit = method !== null && (method !== "EMAIL_OTP" || emailSent);

  return (
    <form noValidate onSubmit={onSubmit} className="flex min-h-0 flex-col">
      <DialogHeader>
        <DialogTitle>{copy.title}</DialogTitle>
        <DialogDescription>{copy.description}</DialogDescription>
      </DialogHeader>

      <DialogBody>
        <FieldGroup>
          {method === "EMAIL_OTP" && !emailSent ? (
            <Field>
              <FieldDescription>
                We&apos;ll send a 6-digit code to {email ?? "your email"}.
              </FieldDescription>
              <Button
                type="button"
                variant="outline"
                onClick={() => void sendEmail()}
                disabled={busy}
              >
                {pending === "send" ? <Spinner /> : <MailIcon />}
                Email me a code
              </Button>
            </Field>
          ) : null}

          {showOtp ? (
            <Field data-invalid={!!error}>
              <FieldLabel htmlFor="proof-code">
                {method === "EMAIL_OTP"
                  ? "Code from your email"
                  : "Code from your authenticator app"}
              </FieldLabel>
              <InputOTP
                id="proof-code"
                maxLength={6}
                pattern={REGEXP_ONLY_DIGITS}
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                value={code}
                onChange={setCode}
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
              <FieldLabel htmlFor="proof-recovery">Backup code</FieldLabel>
              <Input
                id="proof-recovery"
                autoComplete="off"
                autoFocus
                spellCheck={false}
                maxLength={20}
                className="font-mono"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                aria-invalid={!!error}
                disabled={busy}
              />
            </Field>
          ) : null}

          {error ? <FieldError>{error}</FieldError> : null}
        </FieldGroup>

        {methods.length > 1 ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t pt-3">
            {methods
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
          onClick={onClose}
          disabled={pending === "submit"}
        >
          Cancel
        </Button>
        {canSubmit ? (
          <Button
            type="submit"
            variant={copy.destructive ? "destructive" : "default"}
            disabled={busy}
          >
            {pending === "submit" ? <Spinner /> : null}
            {copy.submit}
          </Button>
        ) : null}
      </DialogFooter>
    </form>
  );
}
