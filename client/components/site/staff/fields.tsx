"use client";

import { useState } from "react";
import type { ComponentProps, ReactNode } from "react";
import { EyeIcon, EyeOffIcon } from "lucide-react";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Input } from "@/components/ui/input";

export const PIN_PATTERN = /^\d{4,6}$/;

export function PasswordInput(
  props: Omit<ComponentProps<typeof InputGroupInput>, "type">,
) {
  const [show, setShow] = useState(false);
  return (
    <InputGroup>
      <InputGroupInput {...props} type={show ? "text" : "password"} />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          size="icon-xs"
          aria-label={show ? "Hide password" : "Show password"}
          aria-pressed={show}
          onClick={() => setShow((value) => !value)}
        >
          {show ? <EyeOffIcon /> : <EyeIcon />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}

/** 4 to 6 digits, hidden like a password. */
export function PinInput(
  props: Omit<ComponentProps<typeof Input>, "type" | "inputMode">,
) {
  return (
    <Input
      {...props}
      type="password"
      inputMode="numeric"
      pattern="[0-9]*"
      maxLength={6}
      autoComplete="off"
      className="max-w-40 tracking-[0.4em]"
    />
  );
}

/** The narrow column the staff pages use. */
export function StaffShell({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description ? (
          <div className="text-sm text-muted-foreground">{description}</div>
        ) : null}
      </div>
      {children}
    </section>
  );
}

/** Field errors for a new password and PIN, each typed twice. */
export function checkPasswordAndPin(values: {
  password?: string;
  confirmPassword?: string;
  pin: string;
  confirmPin: string;
}) {
  const errors: Record<string, string> = {};
  if (values.password !== undefined) {
    if (values.password.length < 15)
      errors.password = "Use at least 15 characters.";
    else if (values.password.length > 128)
      errors.password = "Use no more than 128 characters.";
    else if (values.password !== values.confirmPassword)
      errors.confirmPassword = "The passwords don't match.";
  }
  if (!PIN_PATTERN.test(values.pin)) errors.pin = "Use 4 to 6 digits.";
  else if (values.pin !== values.confirmPin)
    errors.confirmPin = "The PINs don't match.";
  return errors;
}
