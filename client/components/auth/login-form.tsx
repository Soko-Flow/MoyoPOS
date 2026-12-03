"use client";

import { useRef, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftIcon, EyeIcon, EyeOffIcon, Fingerprint } from "lucide-react";
import {
  BrowserWaitHint,
  EMAIL,
  ENTER,
  errorsFor,
  GoogleIcon,
  isCancelled,
  messageFor,
} from "@/components/auth/shared";
import { Button } from "@/components/ui/button";
import {
  Field,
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
import type { SignInResult } from "@/lib/api";
import {
  getRememberedEmail,
  rememberEmail,
  setPendingVerification,
} from "@/lib/auth-flow";

type Step = "choose" | "email" | "password";
type Errors = { email?: string; password?: string; form?: string };

export function LoginForm() {
  const [step, setStep] = useState<Step>("choose");
  const [email, setEmail] = useState(() => getRememberedEmail() ?? "");
  const [errors, setErrors] = useState<Errors>({});
  const [showPassword, setShowPassword] = useState(false);
  const router = useRouter();
  const [pending, setPending] = useState<
    "google" | "password" | "passkey" | null
  >(null);
  const emailRef = useRef<HTMLInputElement>(null);

  function goTo(next: Step) {
    setErrors({});
    setStep(next);
  }

  function finish(result: SignInResult) {
    if (result.status === "mfaRequired") {
      const { methods, emailCodeSent, expiresAt } = result;
      setPendingVerification({
        kind: "mfa",
        methods,
        emailCodeSent,
        expiresAt,
      });
      router.push("/app/verify/");
    }
  }

  async function onBrowserSignIn(
    kind: "google" | "passkey",
    run: () => Promise<SignInResult>,
  ) {
    setErrors({});
    setPending(kind);
    try {
      finish(await run());
    } catch (error) {
      if (!isCancelled(error)) setErrors({ form: messageFor(error) });
    } finally {
      setPending(null);
    }
  }

  const onGoogle = () => onBrowserSignIn("google", authApi.signInWithGoogle);
  const onPasskey = () => onBrowserSignIn("passkey", authApi.signInWithPasskey);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (step === "email") {
      const value = email.trim();
      if (!EMAIL.test(value)) {
        setErrors({ email: "Enter a valid email address." });
        return;
      }
      setEmail(value);
      goTo("password");
      return;
    }

    const password = String(
      new FormData(event.currentTarget).get("password") ?? "",
    );
    if (!password) {
      setErrors({ password: "Enter your password." });
      return;
    }

    setErrors({});
    setPending("password");
    try {
      finish(await authApi.login(email, password));
    } catch (error) {
      if (isApiError(error, "EMAIL_NOT_VERIFIED")) {
        setPendingVerification({
          kind: "email",
          email,
          codeSentAt: Date.now(),
        });
        router.push("/app/verify/");
        return;
      }
      setErrors(errorsFor(error, ["email", "password"] as const));
    } finally {
      setPending(null);
    }
  }

  if (step === "choose") {
    return (
      <div key="choose" className={`flex flex-col gap-5 ${ENTER}`}>
        <Button
          type="button"
          size="lg"
          className="w-full bg-neutral-950 text-white hover:bg-neutral-800 dark:border-border"
          onClick={onGoogle}
          disabled={pending !== null}
        >
          {pending === "google" ? <Spinner /> : <GoogleIcon />}
          Continue with Google
        </Button>

        <Button
          type="button"
          size="lg"
          className="w-full bg-neutral-950 text-white hover:bg-neutral-800 dark:border-border"
          onClick={onPasskey}
          disabled={pending !== null}
        >
          {pending === "passkey" ? <Spinner /> : <Fingerprint />}
          Continue with Passkey
        </Button>

        <FieldSeparator>or</FieldSeparator>

        <Button
          type="button"
          variant="outline"
          size="lg"
          className="w-full"
          onClick={() => goTo("email")}
          disabled={pending !== null}
        >
          Continue with email
        </Button>

        {pending === "google" || pending === "passkey" ? (
          <BrowserWaitHint />
        ) : null}
        {errors.form ? <FieldError>{errors.form}</FieldError> : null}
      </div>
    );
  }

  return (
    <form key="email-form" noValidate onSubmit={onSubmit} className={ENTER}>
      <FieldGroup>
        <Field data-invalid={!!errors.email}>
          <div className="flex items-center justify-between">
            <FieldLabel htmlFor="email">Email</FieldLabel>
            {step === "password" ? (
              <button
                type="button"
                className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                onClick={() => {
                  goTo("email");
                  requestAnimationFrame(() => emailRef.current?.focus());
                }}
                disabled={pending !== null}
              >
                Change
              </button>
            ) : null}
          </div>
          <Input
            ref={emailRef}
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            placeholder="you@business.com"
            autoFocus={step === "email"}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            readOnly={step === "password"}
            aria-invalid={!!errors.email}
            className={
              step === "password"
                ? "bg-muted/50 text-muted-foreground"
                : undefined
            }
          />
          <FieldError>{errors.email}</FieldError>
        </Field>

        {step === "password" ? (
          <Field
            key="password"
            data-invalid={!!errors.password}
            className={ENTER}
          >
            <div className="flex items-center justify-between">
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <Link
                href="/app/forgot-password/"
                onClick={() => rememberEmail(email)}
                className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <InputGroup>
              <InputGroupInput
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                autoFocus
                aria-invalid={!!errors.password}
                disabled={pending !== null}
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
            <FieldError>{errors.password}</FieldError>
          </Field>
        ) : null}

        {errors.form ? <FieldError>{errors.form}</FieldError> : null}

        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={pending !== null}
        >
          {pending === "password" ? <Spinner /> : null}
          {step === "email" ? "Continue" : "Sign in"}
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="self-center"
          onClick={() => {
            setShowPassword(false);
            goTo("choose");
          }}
          disabled={pending !== null}
        >
          <ArrowLeftIcon />
          Other sign-in options
        </Button>
      </FieldGroup>
    </form>
  );
}
