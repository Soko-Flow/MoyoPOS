"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { REGEXP_ONLY_DIGITS, REGEXP_ONLY_DIGITS_AND_CHARS } from "input-otp";
import {
  ArrowLeftIcon,
  KeyRoundIcon,
  MailIcon,
  SmartphoneIcon,
} from "lucide-react";
import { ENTER, isCancelled, messageFor } from "@/components/auth/shared";

import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import { Spinner } from "@/components/ui/spinner";
import { authApi, isApiError } from "@/lib/api";
import {
  clearPendingVerification,
  getPendingVerification,
  setPendingVerification,
  setSignInNotice,
  type MfaMethod,
  type PendingVerification,
} from "@/lib/auth-flow";

type Method = MfaMethod | "EMAIL_VERIFICATION";
type Pending = "verify" | "resend" | null;

const RESEND_SECONDS = 60;
const SLOT = "h-12 w-auto min-w-0 flex-1 text-lg";

const CODE_LENGTH: Record<Method, number> = {
  EMAIL_VERIFICATION: 6,
  AUTHENTICATOR_APP: 6,
  EMAIL_OTP: 6,
  RECOVERY_CODE: 10,
};

const ALTERNATIVES: Record<
  MfaMethod,
  { label: string; icon: typeof MailIcon }
> = {
  AUTHENTICATOR_APP: {
    label: "Use your authenticator app",
    icon: SmartphoneIcon,
  },
  EMAIL_OTP: { label: "Email me a code", icon: MailIcon },
  RECOVERY_CODE: { label: "Use a backup code", icon: KeyRoundIcon },
};

function initialMethod(flow: PendingVerification | null): Method {
  if (!flow || flow.kind === "email") return "EMAIL_VERIFICATION";
  if (flow.methods.includes("AUTHENTICATOR_APP")) return "AUTHENTICATOR_APP";
  if (flow.methods.includes("EMAIL_OTP")) return "EMAIL_OTP";
  return "RECOVERY_CODE";
}

function initialCooldown(flow: PendingVerification | null): number {
  if (!flow) return 0;
  if (flow.kind === "email") {
    const elapsed = Math.floor((Date.now() - flow.codeSentAt) / 1000);
    return Math.max(0, RESEND_SECONDS - elapsed);
  }
  return flow.emailCodeSent ? RESEND_SECONDS : 0;
}

export function VerifyCodeForm() {
  const router = useRouter();
  const [flow, setFlow] = useState(getPendingVerification);
  const [method, setMethod] = useState<Method>(() => initialMethod(flow));
  const [cooldown, setCooldown] = useState(() => initialCooldown(flow));
  const [emailSent, setEmailSent] = useState(
    () =>
      flow?.kind === "email" || (flow?.kind === "mfa" && flow.emailCodeSent),
  );
  const [code, setCode] = useState("");
  const [errors, setErrors] = useState<{ code?: string; form?: string }>({});
  const [pending, setPending] = useState<Pending>(null);
  const [expired, setExpired] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!flow) router.replace("/app/login/");
  }, [flow, router]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  if (!flow) return null;

  const length = CODE_LENGTH[method];
  const isBackupCode = method === "RECOVERY_CODE";
  const usesEmail = method === "EMAIL_VERIFICATION" || method === "EMAIL_OTP";

  function backToSignIn() {
    clearPendingVerification();
    router.replace("/app/login/");
  }

  async function sendEmailCode() {
    if (!flow) return;
    setErrors({});
    setPending("resend");
    try {
      if (flow.kind === "email") await authApi.resendCode(flow.email);
      else await authApi.sendMfaEmailCode();
      setEmailSent(true);
      setCooldown(RESEND_SECONDS);
    } catch (error) {
      if (isApiError(error, "MFA_TOKEN_INVALID")) setExpired(true);
      else if (!isCancelled(error)) setErrors({ form: messageFor(error) });
    } finally {
      setPending(null);
    }
  }

  async function switchTo(next: MfaMethod) {
    setCode("");
    setErrors({});
    setMethod(next);
    if (next === "EMAIL_OTP" && !emailSent) await sendEmailCode();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!flow || pending !== null) return;
    if (code.length !== length) {
      setErrors({
        code: isBackupCode
          ? "Enter all 10 characters of the backup code."
          : "Enter the 6-digit code.",
      });
      return;
    }

    setErrors({});
    setPending("verify");
    try {
      const result =
        flow.kind === "email"
          ? await authApi.verifyEmail(flow.email, code)
          : await authApi.verifyMfa(
              method as MfaMethod,
              isBackupCode ? `${code.slice(0, 5)}-${code.slice(5)}` : code,
            );

      if (result.status === "mfaRequired") {
        const next: PendingVerification = {
          kind: "mfa",
          methods: result.methods,
          emailCodeSent: result.emailCodeSent,
          expiresAt: result.expiresAt,
        };
        setPendingVerification(next);
        setFlow(next);
        setMethod(initialMethod(next));
        setCooldown(initialCooldown(next));
        setEmailSent(result.emailCodeSent);
        setCode("");
        return;
      }

      clearPendingVerification();
      if (result.recoveryCodesRemaining !== undefined) {
        setSignInNotice({
          recoveryCodesRemaining: result.recoveryCodesRemaining,
        });
      }
    } catch (error) {
      if (isApiError(error, "MFA_TOKEN_INVALID")) {
        setExpired(true);
        return;
      }
      setCode("");
      setErrors({ code: messageFor(error) });
    } finally {
      setPending(null);
    }
  }

  if (expired) {
    return (
      <div className={`flex flex-col gap-6 ${ENTER}`}>
        <Heading
          title="Sign-in expired"
          description="For your security, two-factor sign-in has to be finished within 5 minutes. Please sign in again."
        />
        <Button size="lg" className="w-full" onClick={backToSignIn}>
          Back to sign in
        </Button>
      </div>
    );
  }

  const alternatives =
    flow.kind === "mfa" ? flow.methods.filter((m) => m !== method) : [];

  return (
    <div className="flex flex-col gap-6">
      <form
        key={method}
        ref={formRef}
        noValidate
        onSubmit={onSubmit}
        className={ENTER}
      >
        <FieldGroup>
          <Heading
            title={
              method === "EMAIL_VERIFICATION"
                ? "Verify your email"
                : method === "RECOVERY_CODE"
                  ? "Use a backup code"
                  : "Two-factor authentication"
            }
            description={
              method === "EMAIL_VERIFICATION" ? (
                <>
                  We sent a 6-digit code to{" "}
                  <span className="text-foreground">
                    {flow.kind === "email" ? flow.email : ""}
                  </span>
                  . It expires in 5 minutes.
                </>
              ) : method === "AUTHENTICATOR_APP" ? (
                "Open your authenticator app and enter the 6-digit code for Moyo."
              ) : method === "EMAIL_OTP" ? (
                "We emailed you a 6-digit sign-in code. It expires in 5 minutes."
              ) : (
                "Enter one of the backup codes you saved when you turned on two-factor authentication. Each code works once."
              )
            }
          />

          <Field data-invalid={!!errors.code}>
            <FieldLabel htmlFor="code" className="sr-only">
              {isBackupCode ? "Backup code" : "Verification code"}
            </FieldLabel>
            <InputOTP
              id="code"
              maxLength={length}
              pattern={
                isBackupCode ? REGEXP_ONLY_DIGITS_AND_CHARS : REGEXP_ONLY_DIGITS
              }
              inputMode={isBackupCode ? "text" : "numeric"}
              autoComplete="one-time-code"
              autoFocus
              value={code}
              pasteTransformer={
                isBackupCode
                  ? (pasted) => pasted.replace(/[s-]/g, "").toUpperCase()
                  : (pasted) => pasted.replace(/s/g, "")
              }
              onChange={(value) =>
                setCode(isBackupCode ? value.toUpperCase() : value)
              }
              onComplete={() => {
                if (pending === null) formRef.current?.requestSubmit();
              }}
              disabled={pending === "verify"}
              containerClassName="w-full"
            >
              {isBackupCode ? (
                <>
                  <InputOTPGroup className="flex-1">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <InputOTPSlot
                        key={i}
                        index={i}
                        aria-invalid={!!errors.code}
                        className={SLOT}
                      />
                    ))}
                  </InputOTPGroup>
                  <InputOTPSeparator className="px-1 text-muted-foreground" />
                  <InputOTPGroup className="flex-1">
                    {[5, 6, 7, 8, 9].map((i) => (
                      <InputOTPSlot
                        key={i}
                        index={i}
                        aria-invalid={!!errors.code}
                        className={SLOT}
                      />
                    ))}
                  </InputOTPGroup>
                </>
              ) : (
                <InputOTPGroup className="flex-1">
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <InputOTPSlot
                      key={i}
                      index={i}
                      aria-invalid={!!errors.code}
                      className={SLOT}
                    />
                  ))}
                </InputOTPGroup>
              )}
            </InputOTP>
            <FieldError className="text-center">{errors.code}</FieldError>
          </Field>

          {errors.form ? (
            <FieldError className="text-center">{errors.form}</FieldError>
          ) : null}

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={pending !== null}
          >
            {pending === "verify" ? <Spinner /> : null}
            {method === "EMAIL_VERIFICATION" ? "Verify email" : "Continue"}
          </Button>

          {usesEmail ? (
            <button
              type="button"
              className="inline-flex items-center justify-center gap-1.5 self-center text-xs text-muted-foreground underline-offset-4 enabled:hover:text-foreground enabled:hover:underline disabled:opacity-60"
              onClick={sendEmailCode}
              disabled={pending !== null || cooldown > 0}
            >
              {pending === "resend" ? <Spinner className="size-3" /> : null}
              {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
            </button>
          ) : null}
        </FieldGroup>
      </form>

      {alternatives.length > 0 ? (
        <div className="flex flex-col items-center gap-1 border-t pt-4">
          <p className="mb-1 text-xs text-muted-foreground">Having trouble?</p>
          {alternatives.map((alt) => {
            const { label, icon: Icon } = ALTERNATIVES[alt];
            return (
              <Button
                key={alt}
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => switchTo(alt)}
                disabled={pending !== null}
              >
                <Icon />
                {label}
              </Button>
            );
          })}
        </div>
      ) : null}

      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="self-center"
        onClick={backToSignIn}
        disabled={pending === "verify"}
      >
        <ArrowLeftIcon />
        Back to sign in
      </Button>
    </div>
  );
}

function Heading({
  title,
  description,
}: {
  title: string;
  description: React.ReactNode;
}) {
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
    </div>
  );
}
