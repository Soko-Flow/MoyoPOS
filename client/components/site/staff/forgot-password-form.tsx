"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { errorsFor } from "@/components/auth/shared";
import { Turnstile } from "@/components/site/turnstile";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { webApi } from "@/lib/web/api";
import { PasswordInput } from "./fields";

type Step = "email" | "code" | "done";

export function StaffForgotPasswordForm() {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [pending, setPending] = useState(false);
  const [human, setHuman] = useState<string | null>(null);
  const [check, setCheck] = useState(0);

  async function sendCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim()) {
      setErrors({ email: "Enter your email." });
      return;
    }
    setPending(true);
    setErrors({});
    try {
      await webApi.forgotPassword(email.trim(), human);
      setStep("code");
    } catch (error) {
      setErrors(errorsFor(error, ["email"] as const));
      setHuman(null);
      setCheck((n) => n + 1);
    } finally {
      setPending(false);
    }
  }

  async function reset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const code = String(form.get("code") ?? "").trim();
    const password = String(form.get("newPassword") ?? "");
    const confirm = String(form.get("confirmPassword") ?? "");
    const next: Record<string, string> = {};
    if (!/^\d{6}$/.test(code)) next.code = "Enter the 6-digit code.";
    if (password.length < 15) next.newPassword = "Use at least 15 characters.";
    else if (password.length > 128)
      next.newPassword = "Use no more than 128 characters.";
    else if (password !== confirm)
      next.confirmPassword = "The passwords don't match.";
    setErrors(next);
    if (Object.keys(next).length) return;

    setPending(true);
    try {
      await webApi.resetPassword(email.trim(), code, password);
      setStep("done");
    } catch (error) {
      setErrors(errorsFor(error, ["code", "newPassword"] as const));
    } finally {
      setPending(false);
    }
  }

  if (step === "done") {
    return (
      <div className="flex flex-col gap-4 text-sm">
        <p>
          Your password was changed and every device was signed out. Sign in
          with your new password.
        </p>
        <Link href="/staff/sign-in/" className={buttonVariants({ size: "lg" })}>
          Sign in
        </Link>
      </div>
    );
  }

  if (step === "code") {
    return (
      <form noValidate onSubmit={reset}>
        <FieldGroup>
          <p className="text-sm text-muted-foreground">
            If {email} has a Moyo account, we sent it a 6-digit code. It expires
            in 5 minutes.
          </p>
          <Field data-invalid={!!errors.code}>
            <FieldLabel htmlFor="code">Code</FieldLabel>
            <Input
              id="code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              autoFocus
              aria-invalid={!!errors.code}
            />
            <FieldError>{errors.code}</FieldError>
          </Field>
          <Field data-invalid={!!errors.newPassword}>
            <FieldLabel htmlFor="newPassword">New password</FieldLabel>
            <PasswordInput
              id="newPassword"
              name="newPassword"
              autoComplete="new-password"
              aria-invalid={!!errors.newPassword}
            />
            <FieldDescription>At least 15 characters.</FieldDescription>
            <FieldError>{errors.newPassword}</FieldError>
          </Field>
          <Field data-invalid={!!errors.confirmPassword}>
            <FieldLabel htmlFor="confirmPassword">
              Confirm new password
            </FieldLabel>
            <PasswordInput
              id="confirmPassword"
              name="confirmPassword"
              autoComplete="new-password"
              aria-invalid={!!errors.confirmPassword}
            />
            <FieldError>{errors.confirmPassword}</FieldError>
          </Field>
          {errors.form ? <FieldError>{errors.form}</FieldError> : null}
          <Button type="submit" size="lg" disabled={pending}>
            {pending ? <Spinner /> : null}
            Change password
          </Button>
        </FieldGroup>
      </form>
    );
  }

  return (
    <form noValidate onSubmit={sendCode}>
      <FieldGroup>
        <Field data-invalid={!!errors.email}>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input
            id="email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoFocus
            aria-invalid={!!errors.email}
          />
          <FieldError>{errors.email}</FieldError>
        </Field>
        <Turnstile key={check} action="forgot-password" onToken={setHuman} />
        {errors.form ? <FieldError>{errors.form}</FieldError> : null}
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <Spinner /> : null}
          Send me a code
        </Button>
      </FieldGroup>
    </form>
  );
}
