"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { CheckIcon, CopyIcon } from "lucide-react";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { authApi } from "@/lib/api";
import type { AuthenticatorSetup, ReauthMethod } from "@/lib/api";
import { QrCode } from "./qr-code";
import { RecoveryCodes } from "./recovery-codes";
import { needsReauth, ReauthForm, reauthMethodsFrom } from "./reauth-form";

type Step =
  | { kind: "loading" }
  | { kind: "reauth"; methods: ReauthMethod[] }
  | { kind: "scan"; setup: AuthenticatorSetup }
  | { kind: "codes"; codes: string[] }
  | { kind: "failed"; message: string };

const SLOT = "h-11 w-auto min-w-0 flex-1 text-base";

async function fetchSetup(): Promise<Step> {
  try {
    return { kind: "scan", setup: await authApi.setupAuthenticator() };
  } catch (error) {
    return needsReauth(error)
      ? { kind: "reauth", methods: reauthMethodsFrom(error) }
      : { kind: "failed", message: messageFor(error) };
  }
}

export function AuthenticatorDialog({
  open,
  onOpenChange,
  onEnabled,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEnabled: () => void;
}) {
  const [locked, setLocked] = useState(false);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next || !locked) onOpenChange(next);
      }}
    >
      <DialogContent>
        {open ? (
          <AuthenticatorSetupFlow
            onClose={() => onOpenChange(false)}
            onEnabled={onEnabled}
            onBusy={setLocked}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function AuthenticatorSetupFlow({
  onClose,
  onEnabled,
  onBusy,
}: {
  onClose: () => void;
  onEnabled: () => void;
  onBusy: (busy: boolean) => void;
}) {
  const [step, setStep] = useState<Step>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    fetchSetup().then((next) => {
      if (active) setStep(next);
    });
    return () => {
      active = false;
    };
  }, [attempt]);

  const load = () => {
    setStep({ kind: "loading" });
    setAttempt((n) => n + 1);
  };

  if (step.kind === "reauth") {
    return <ReauthForm methods={step.methods} onCancel={onClose} onDone={load} />;
  }

  const header = (
    <DialogHeader>
      <DialogTitle>
        {step.kind === "codes"
          ? "Save your backup codes"
          : "Set up authenticator app"}
      </DialogTitle>
      {step.kind === "scan" || step.kind === "loading" ? (
        <DialogDescription>
          Scan the QR code with an app like Google Authenticator or Microsoft
          Authenticator, then enter the 6-digit code it shows.
        </DialogDescription>
      ) : null}
    </DialogHeader>
  );

  switch (step.kind) {
    case "loading":
      return (
        <>
          {header}
          <DialogBody className="items-center">
            <Skeleton className="size-48" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-11 w-full" />
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button disabled>Turn on</Button>
          </DialogFooter>
        </>
      );
    case "failed":
      return (
        <>
          {header}
          <DialogBody>
            <FieldError>{step.message}</FieldError>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
            <Button variant="outline" onClick={load}>
              Try again
            </Button>
          </DialogFooter>
        </>
      );
    case "codes":
      return (
        <>
          {header}
          <RecoveryCodes codes={step.codes} onDone={onClose} />
        </>
      );
    case "scan":
      return (
        <>
          {header}
          <ScanStep
            setup={step.setup}
            onCancel={onClose}
            onBusy={onBusy}
            onEnabled={(codes) => {
              onEnabled();
              if (codes?.length) setStep({ kind: "codes", codes });
              else onClose();
            }}
          />
        </>
      );
  }
}

function ScanStep({
  setup,
  onCancel,
  onEnabled,
  onBusy,
}: {
  setup: AuthenticatorSetup;
  onCancel: () => void;
  onBusy: (busy: boolean) => void;
  onEnabled: (recoveryCodes: string[] | null) => void;
}) {
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const grouped = setup.secret.match(/.{1,4}/g)?.join(" ") ?? setup.secret;

  async function copySecret() {
    try {
      await navigator.clipboard.writeText(setup.secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (code.length !== 6) {
      setError("Enter the 6-digit code from your app.");
      return;
    }
    setPending(true);
    onBusy(true);
    setError(null);
    try {
      const result = await authApi.enableAuthenticator(code);
      onBusy(false);
      onEnabled(result.recoveryCodes);
    } catch (err) {
      setCode("");
      setError(messageFor(err));
    } finally {
      onBusy(false);
      setPending(false);
    }
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex min-h-0 flex-col">
      <DialogBody>
        <div className="flex flex-col items-center gap-3">
          <QrCode
            value={setup.otpauthUrl}
            label="QR code for your authenticator app"
          />
          <div className="flex w-full flex-col gap-1.5">
            <p className="text-center text-xs text-muted-foreground">
              Can&apos;t scan it? Enter this key in your app instead:
            </p>
            <div className="flex items-center gap-2 border bg-muted/30 px-3 py-2">
              <code className="min-w-0 flex-1 font-mono text-xs break-all select-all">
                {grouped}
              </code>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={copied ? "Copied" : "Copy key"}
                onClick={() => void copySecret()}
              >
                {copied ? <CheckIcon /> : <CopyIcon />}
              </Button>
            </div>
          </div>
        </div>

        <Field data-invalid={!!error}>
          <FieldLabel htmlFor="authenticator-code">Code from your app</FieldLabel>
          <InputOTP
            id="authenticator-code"
            maxLength={6}
            pattern={REGEXP_ONLY_DIGITS}
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={setCode}
            disabled={pending}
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
        </Field>
      </DialogBody>
      <DialogFooter>
        <Button
          type="button"
          variant="ghost"
          onClick={onCancel}
          disabled={pending}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? <Spinner /> : null}
          Turn on
        </Button>
      </DialogFooter>
    </form>
  );
}
