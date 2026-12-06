"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { FingerprintIcon, ShieldCheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { authApi } from "@/lib/api";
import { usePasskeys } from "@/lib/use-passkeys";
import type { Approval } from "@/lib/api";
import { formatDateTime, humanize } from "@/lib/format";
import { errorText } from "@/lib/messages";
import { OtpInput } from "./otp-input";

function summaryRows(summary: Record<string, unknown>) {
  return Object.entries(summary)
    .filter(([key, value]) => key !== "title" && value !== undefined)
    .map(([key, value]) => ({
      key,
      label: humanize(key.replace(/([a-z])([A-Z])/g, "$1_$2")),
      value:
        value === null
          ? "None"
          : key.endsWith("At") && typeof value === "string"
            ? formatDateTime(value)
            : typeof value === "object"
              ? JSON.stringify(value)
              : String(value),
    }));
}

/**
 * Level-B approval (OWASP transaction authorization): shows what is being
 * approved and confirms it with a passkey or an authenticator code.
 */
export function ApprovalDialog({
  approval,
  onDone,
  onCancel,
}: {
  approval: Approval | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog
      open={approval !== null}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogContent>
        {approval ? (
          <ApprovalForm
            key={approval.id}
            approval={approval}
            onDone={onDone}
            onCancel={onCancel}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ApprovalForm({
  approval,
  onDone,
  onCancel,
}: {
  approval: Approval;
  onDone: () => void;
  onCancel: () => void;
}) {
  const passkeys = usePasskeys();
  const canPasskey =
    approval.methods.includes("PASSKEY") && passkeys;
  const canCode = approval.methods.includes("AUTHENTICATOR_APP");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<"code" | "passkey" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const title =
    typeof approval.summary.title === "string"
      ? approval.summary.title
      : humanize(approval.action);

  async function run(kind: "code" | "passkey") {
    setPending(kind);
    setError(null);
    try {
      await authApi.approve(
        approval.id,
        kind === "code" ? "AUTHENTICATOR_APP" : "PASSKEY",
        kind === "code" ? code.trim() : undefined,
      );
      onDone();
    } catch (err) {
      setError(errorText(err));
      setPending(null);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (code.trim().length !== 6) {
      setError("Enter the 6-digit code.");
      return;
    }
    void run("code");
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex min-h-0 flex-col">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <ShieldCheckIcon className="size-4" />
          Approve: {title}
        </DialogTitle>
        <DialogDescription>
          Check the details, then approve with a passkey or your authenticator
          app. The approval only works for this exact change, in this session,
          until {formatDateTime(approval.expiresAt)}.
        </DialogDescription>
      </DialogHeader>

      <div className="flex min-h-0 flex-col gap-4 overflow-y-auto p-4">
        <dl className="divide-y border bg-card">
          {summaryRows(approval.summary).map((row) => (
            <div
              key={row.key}
              className="flex items-start justify-between gap-6 px-3 py-2.5"
            >
              <dt className="text-muted-foreground">{row.label}</dt>
              <dd className="text-right font-medium break-all">{row.value}</dd>
            </div>
          ))}
        </dl>

        {canPasskey ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => void run("passkey")}
            disabled={pending !== null}
          >
            {pending === "passkey" ? <Spinner /> : <FingerprintIcon />}
            Approve with a passkey
          </Button>
        ) : null}

        {canCode ? (
          <Field data-invalid={!!error}>
            <FieldLabel htmlFor="approval-code">
              Code from your authenticator app
            </FieldLabel>
            <OtpInput
              id="approval-code"
              value={code}
              onChange={setCode}
              disabled={pending !== null}
              invalid={!!error}
              pattern={REGEXP_ONLY_DIGITS}
            />
          </Field>
        ) : null}

        {!canCode && !canPasskey ? (
          <p className="text-muted-foreground">
            Approvals need a passkey or an authenticator app, and passkeys
            don&apos;t work on this address. Add an authenticator app in the
            Moyo app (Settings → Security).
          </p>
        ) : null}

        {error ? <FieldError>{error}</FieldError> : null}
      </div>

      <DialogFooter>
        <Button
          type="button"
          variant="ghost"
          onClick={onCancel}
          disabled={pending !== null}
        >
          Cancel
        </Button>
        {canCode ? (
          <Button type="submit" disabled={pending !== null}>
            {pending === "code" ? <Spinner /> : null}
            Approve
          </Button>
        ) : null}
      </DialogFooter>
    </form>
  );
}
