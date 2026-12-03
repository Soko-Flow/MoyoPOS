"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import {
  ArrowLeftIcon,
  CheckIcon,
  CircleCheckIcon,
  EyeIcon,
  EyeOffIcon,
} from "lucide-react";
import {
  EMAIL,
  ENTER,
  errorsFor,
  isCancelled,
  messageFor,
  PASSWORD_MAX,
  PASSWORD_MIN,
} from "@/components/auth/shared";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import { Spinner } from "@/components/ui/spinner";
import { authApi, isApiError } from "@/lib/api";
import { getRememberedEmail, rememberEmail } from "@/lib/auth-flow";
import { cn } from "@/lib/utils";

type Step = "email" | "reset" | "done";
type Errors = {
  email?: string;
  code?: string;
  newPassword?: string;
  form?: string;
};

const RESEND_SECONDS = 60; // the server's resend cooldown
const SLOT = "h-12 w-auto min-w-0 flex-1 text-lg";

export function ForgotPasswordForm() {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState(() => getRememberedEmail() ?? "");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState<"send" | "resend" | "reset" | null>(
    null,
  );
  const [cooldown, setCooldown] = useState(0);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  /** Always 202 from the server, whether or not the account exists. */
  async function sendCode(kind: "send" | "resend", address: string) {
    setErrors({});
    setPending(kind);
    try {
      await authApi.forgotPassword(address);
      setCooldown(RESEND_SECONDS);
      if (kind === "send") {
        setCode("");
        setStep("reset");
      }
    } catch (error) {
      if (!isCancelled(error)) setErrors(errorsFor(error, ["email"] as const));
    } finally {
      setPending(null);
    }
  }

  async function onSubmitEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = email.trim();
    if (!EMAIL.test(value)) {
      setErrors({ email: "Enter a valid email address." });
      return;
    }
    setEmail(value);
    rememberEmail(value);
    await sendCode("send", value);
  }

  async function onSubmitReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Errors = {};
    if (code.length !== 6) next.code = "Enter the 6-digit code.";
    if (password.length < PASSWORD_MIN)
      next.newPassword = `Use at least ${PASSWORD_MIN} characters.`;
    else if (password.length > PASSWORD_MAX)
      next.newPassword = `Use no more than ${PASSWORD_MAX} characters.`;
    setErrors(next);
    if (next.code || next.newPassword) return;

    setPending("reset");
    try {
      await authApi.resetPassword({ email, code, newPassword: password });
      setPassword("");
      setCode("");
      setShowPassword(false);
      setStep("done");
    } catch (error) {
      // Wrong code, wrong email and inactive account all look the same (INVALID_CODE).
      if (isApiError(error, "INVALID_CODE")) {
        setCode("");
        setErrors({ code: messageFor(error) });
      } else {
        setErrors(errorsFor(error, ["code", "newPassword"] as const));
      }
    } finally {
      setPending(null);
    }
  }

  if (step === "done") {
    return (
      <div key="done" className={`flex flex-col gap-6 ${ENTER}`}>
        <CircleCheckIcon className="size-10 text-foreground" aria-hidden />
        <Heading
          title="Password updated"
          description="You've been signed out on every device. Sign in with your new password. Two-factor authentication and passkeys stay as they were."
        />
        <Link
          href="/app/login/"
          className={cn(buttonVariants({ size: "lg" }), "w-full")}
        >
          Sign in
        </Link>
      </div>
    );
  }

  if (step === "email") {
    return (
      <div key="email" className={`flex flex-col gap-6 ${ENTER}`}>
        <Heading
          title="Reset your password"
          description="Enter the email you use for MarketFlow. We'll send you a code to set a new password."
        />
        <form noValidate onSubmit={onSubmitEmail}>
          <FieldGroup>
            <Field data-invalid={!!errors.email}>
              <FieldLabel htmlFor="email">Email</FieldLabel>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                placeholder="you@business.com"
                autoFocus
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                aria-invalid={!!errors.email}
                disabled={pending !== null}
              />
              <FieldError>{errors.email}</FieldError>
            </Field>

            {errors.form ? <FieldError>{errors.form}</FieldError> : null}

            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={pending !== null}
            >
              {pending === "send" ? <Spinner /> : null}
              Send reset code
            </Button>

            <Link
              href="/app/login/"
              className={cn(
                buttonVariants({ variant: "ghost", size: "sm" }),
                "self-center",
              )}
            >
              <ArrowLeftIcon />
              Back to sign in
            </Link>
          </FieldGroup>
        </form>
      </div>
    );
  }

  const passwordOk =
    password.length >= PASSWORD_MIN && password.length <= PASSWORD_MAX;

  return (
    <div key="reset" className={`flex flex-col gap-6 ${ENTER}`}>
      <Heading
        title="Check your email"
        description={
          <>
            If an account exists for{" "}
            <span className="text-foreground">{email}</span>, we sent a 6-digit
            code. It expires in 5 minutes.
          </>
        }
      />

      <form noValidate onSubmit={onSubmitReset}>
        <FieldGroup>
          <Field data-invalid={!!errors.code}>
            <FieldLabel htmlFor="code">Reset code</FieldLabel>
            <InputOTP
              id="code"
              maxLength={6}
              pattern={REGEXP_ONLY_DIGITS}
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              value={code}
              onChange={setCode}
              onComplete={() => passwordRef.current?.focus()}
              disabled={pending === "reset"}
              containerClassName="w-full"
            >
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
            </InputOTP>
            <FieldError>{errors.code}</FieldError>
          </Field>

          <Field data-invalid={!!errors.newPassword}>
            <FieldLabel htmlFor="new-password">New password</FieldLabel>
            <InputGroup>
              <InputGroupInput
                ref={passwordRef}
                id="new-password"
                name="new-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                maxLength={PASSWORD_MAX}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                aria-invalid={!!errors.newPassword}
                aria-describedby="new-password-hint"
                disabled={pending === "reset"}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  size="icon-xs"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
            {errors.newPassword ? (
              <FieldError>{errors.newPassword}</FieldError>
            ) : (
              <FieldDescription
                id="new-password-hint"
                className={cn(
                  "flex items-center gap-1.5",
                  passwordOk && "text-foreground",
                )}
              >
                {passwordOk ? <CheckIcon className="size-3.5" /> : null}
                {passwordOk
                  ? "Long enough"
                  : `At least ${PASSWORD_MIN} characters (${password.length}/${PASSWORD_MIN}). A short sentence works well.`}
              </FieldDescription>
            )}
          </Field>

          {errors.form ? <FieldError>{errors.form}</FieldError> : null}

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={pending !== null}
          >
            {pending === "reset" ? <Spinner /> : null}
            Reset password
          </Button>

          <button
            type="button"
            className="inline-flex items-center justify-center gap-1.5 self-center text-xs text-muted-foreground underline-offset-4 enabled:hover:text-foreground enabled:hover:underline disabled:opacity-60"
            onClick={() => sendCode("resend", email)}
            disabled={pending !== null || cooldown > 0}
          >
            {pending === "resend" ? <Spinner className="size-3" /> : null}
            {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
          </button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="self-center"
            onClick={() => {
              setErrors({});
              setCode("");
              setPassword("");
              setStep("email");
            }}
            disabled={pending === "reset"}
          >
            <ArrowLeftIcon />
            Use a different email
          </Button>
        </FieldGroup>
      </form>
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
