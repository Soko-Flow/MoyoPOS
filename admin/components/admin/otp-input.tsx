"use client";

import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@/components/ui/input-otp";

const SLOT = "h-11 w-auto min-w-0 flex-1 text-base";

/** Six-digit code field, as in the client's 2FA screens. */
export function OtpInput({
  id,
  value,
  onChange,
  disabled,
  invalid,
  pattern,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  pattern?: string;
}) {
  return (
    <InputOTP
      id={id}
      maxLength={6}
      pattern={pattern}
      inputMode="numeric"
      autoComplete="one-time-code"
      autoFocus
      value={value}
      onChange={onChange}
      disabled={disabled}
      containerClassName="w-full"
    >
      <InputOTPGroup className="flex-1">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <InputOTPSlot
            key={i}
            index={i}
            aria-invalid={invalid}
            className={SLOT}
          />
        ))}
      </InputOTPGroup>
    </InputOTP>
  );
}
