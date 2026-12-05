"use client";

import { useState } from "react";
import type { ComponentProps } from "react";
import { EyeIcon, EyeOffIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";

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
