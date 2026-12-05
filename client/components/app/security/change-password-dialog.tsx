"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { CheckIcon, CircleCheckIcon, EyeIcon, EyeOffIcon } from "lucide-react";
import {
  errorsFor,
  PASSWORD_MAX,
  PASSWORD_MIN,
} from "@/components/auth/shared";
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
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { authApi } from "@/lib/api";
import { cn } from "@/lib/utils";

type Errors = Partial<Record<"currentPassword" | "newPassword" | "form", string>>;

export function ChangePasswordDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => onOpenChange(next)}>
      <DialogContent>
        {open ? <ChangePasswordForm onClose={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function ChangePasswordForm({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [show, setShow] = useState(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [done, setDone] = useState<{ revoked: number } | null>(null);

  const nextOk = next.length >= PASSWORD_MIN && next.length <= PASSWORD_MAX;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const found: Errors = {};
    if (!current) found.currentPassword = "Enter your current password.";
    if (next.length < PASSWORD_MIN)
      found.newPassword = `Use at least ${PASSWORD_MIN} characters.`;
    else if (next.length > PASSWORD_MAX)
      found.newPassword = `Use no more than ${PASSWORD_MAX} characters.`;
    else if (next === current)
      found.newPassword = "Choose a password you haven't just used.";
    setErrors(found);
    if (Object.keys(found).length) return;

    setPending(true);
    try {
      const result = await authApi.changePassword({
        currentPassword: current,
        newPassword: next,
      });
      setCurrent("");
      setNext("");
      setDone({ revoked: result.revokedSessions });
    } catch (error) {
      setErrors(errorsFor(error, ["currentPassword", "newPassword"] as const));
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CircleCheckIcon className="size-4 text-emerald-600 dark:text-emerald-400" />
            Password updated
          </DialogTitle>
        </DialogHeader>
        <DialogBody>
          <p className="text-xs text-muted-foreground">
            {done.revoked > 0
              ? `You stay signed in here. ${done.revoked} other ${done.revoked === 1 ? "device was" : "devices were"} signed out.`
              : "You stay signed in here. Use your new password next time you sign in."}
          </p>
        </DialogBody>
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex min-h-0 flex-col">
      <DialogHeader>
        <DialogTitle>Change password</DialogTitle>
        <DialogDescription>
          Other devices will be signed out. Two-factor authentication and
          passkeys stay as they are.
        </DialogDescription>
      </DialogHeader>

      <DialogBody>
        <FieldGroup>
          <Field data-invalid={!!errors.currentPassword}>
            <FieldLabel htmlFor="current-password">Current password</FieldLabel>
            <Input
              id="current-password"
              type={show ? "text" : "password"}
              autoComplete="current-password"
              autoFocus
              maxLength={PASSWORD_MAX}
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              aria-invalid={!!errors.currentPassword}
              disabled={pending}
            />
            {errors.currentPassword ? (
              <FieldError>{errors.currentPassword}</FieldError>
            ) : null}
          </Field>

          <Field data-invalid={!!errors.newPassword}>
            <FieldLabel htmlFor="change-new-password">New password</FieldLabel>
            <InputGroup>
              <InputGroupInput
                id="change-new-password"
                type={show ? "text" : "password"}
                autoComplete="new-password"
                maxLength={PASSWORD_MAX}
                value={next}
                onChange={(e) => setNext(e.target.value)}
                aria-invalid={!!errors.newPassword}
                aria-describedby="change-new-password-hint"
                disabled={pending}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  size="icon-xs"
                  aria-label={show ? "Hide passwords" : "Show passwords"}
                  aria-pressed={show}
                  onClick={() => setShow((v) => !v)}
                >
                  {show ? <EyeOffIcon /> : <EyeIcon />}
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
            {errors.newPassword ? (
              <FieldError>{errors.newPassword}</FieldError>
            ) : (
              <FieldDescription
                id="change-new-password-hint"
                className={cn(
                  "flex items-center gap-1.5",
                  nextOk && "text-foreground",
                )}
              >
                {nextOk ? <CheckIcon className="size-3.5" /> : null}
                {nextOk
                  ? "Long enough"
                  : `At least ${PASSWORD_MIN} characters (${next.length}/${PASSWORD_MIN}). A short sentence works well.`}
              </FieldDescription>
            )}
          </Field>

          {errors.form ? <FieldError>{errors.form}</FieldError> : null}
        </FieldGroup>
      </DialogBody>

      <DialogFooter>
        <Button
          type="button"
          variant="ghost"
          onClick={onClose}
          disabled={pending}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? <Spinner /> : null}
          Update password
        </Button>
      </DialogFooter>
    </form>
  );
}
