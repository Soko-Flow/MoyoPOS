"use client";

import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Checkbox } from "@/components/ui/checkbox";
import { ArrowLeftIcon, CheckIcon, EyeIcon, EyeOffIcon } from "lucide-react";
import {
  BrowserWaitHint,
  EMAIL,
  ENTER,
  errorsFor,
  GoogleIcon,
  isCancelled,
  messageFor,
  PASSWORD_MAX,
  PASSWORD_MIN,
} from "@/components/auth/shared";
import { authApi } from "@/lib/api";
import { setPendingVerification } from "@/lib/auth-flow";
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
import { cn } from "@/lib/utils";

type Step = "choose" | "email" | "details";
type Errors = {
  name?: string;
  email?: string;
  password?: string;
  form?: string;
};

const NAME_MAX = 100;

export function RegisterForm() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("choose");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState<"google" | "submit" | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const [marketingOptIn, setMarketingOptIn] = useState(false);

  function goTo(next: Step) {
    setErrors({});
    setStep(next);
  }

  async function onGoogle() {
    setErrors({});
    setPending("google");
    try {
      const result = await authApi.signInWithGoogle();
      if (result.status === "mfaRequired") {
        // Google was linked to an existing account that has 2FA on.
        const { methods, emailCodeSent, expiresAt } = result;
        setPendingVerification({
          kind: "mfa",
          methods,
          emailCodeSent,
          expiresAt,
        });
        router.push("/app/verify/");
      }
      // "signedIn": the GuestOnly guard moves to /app/.
    } catch (error) {
      if (!isCancelled(error)) setErrors({ form: messageFor(error) });
    } finally {
      setPending(null);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (step === "email") {
      const value = email.trim();
      if (!EMAIL.test(value)) {
        setErrors({ email: "Enter a valid email address." });
        return;
      }
      setEmail(value);
      goTo("details");
      return;
    }

    const next: Errors = {};
    const trimmedName = name.trim();
    if (!trimmedName) next.name = "Enter your name.";
    else if (trimmedName.length > NAME_MAX)
      next.name = `Use at most ${NAME_MAX} characters.`;
    if (password.length < PASSWORD_MIN)
      next.password = `Use at least ${PASSWORD_MIN} characters.`;
    else if (password.length > PASSWORD_MAX)
      next.password = `Use no more than ${PASSWORD_MAX} characters.`;
    setErrors(next);
    if (next.name || next.password) return;

    setPending("submit");
    try {
      await authApi.register({
        name: trimmedName,
        email,
        password,
        marketingOptIn,
      });
      setPassword("");
      setPendingVerification({ kind: "email", email, codeSentAt: Date.now() });
      router.push("/app/verify/");
    } catch (error) {
      if (!isCancelled(error)) {
        setErrors(errorsFor(error, ["name", "email", "password"] as const));
      }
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

        {pending === "google" ? <BrowserWaitHint /> : null}
        {errors.form ? <FieldError>{errors.form}</FieldError> : null}
      </div>
    );
  }

  const passwordOk =
    password.length >= PASSWORD_MIN && password.length <= PASSWORD_MAX;

  return (
    <form key="email-form" noValidate onSubmit={onSubmit} className={ENTER}>
      <FieldGroup>
        <Field data-invalid={!!errors.email}>
          <div className="flex items-center justify-between">
            <FieldLabel htmlFor="email">Email</FieldLabel>
            {step === "details" ? (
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
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            readOnly={step === "details"}
            aria-invalid={!!errors.email}
            className={
              step === "details"
                ? "bg-muted/50 text-muted-foreground"
                : undefined
            }
          />
          <FieldError>{errors.email}</FieldError>
        </Field>

        {step === "details" ? (
          <div key="details" className={`flex flex-col gap-5 ${ENTER}`}>
            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor="name">Full name</FieldLabel>
              <Input
                id="name"
                name="name"
                autoComplete="name"
                autoFocus
                maxLength={NAME_MAX}
                value={name}
                onChange={(event) => setName(event.target.value)}
                aria-invalid={!!errors.name}
                disabled={pending !== null}
              />
              <FieldError>{errors.name}</FieldError>
            </Field>

            <Field data-invalid={!!errors.password}>
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <InputGroup>
                <InputGroupInput
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  maxLength={PASSWORD_MAX}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  aria-invalid={!!errors.password}
                  aria-describedby="password-hint"
                  disabled={pending !== null}
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
              {errors.password ? (
                <FieldError>{errors.password}</FieldError>
              ) : (
                <FieldDescription
                  id="password-hint"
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

            <label className="flex items-start gap-2.5 text-xs leading-relaxed text-muted-foreground">
              <Checkbox
                className="mt-0.5"
                checked={marketingOptIn}
                onCheckedChange={(checked) => setMarketingOptIn(checked)}
                disabled={pending !== null}
              />
              Send me product news and offers from MarketFlow by email. I can
              unsubscribe at any time.
            </label>
          </div>
        ) : null}

        {errors.form ? <FieldError>{errors.form}</FieldError> : null}

        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={pending !== null}
        >
          {pending === "submit" ? <Spinner /> : null}
          {step === "email" ? "Continue" : "Create account"}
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
          Other sign-up options
        </Button>
      </FieldGroup>
    </form>
  );
}
