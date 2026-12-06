"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";

export type ConfirmRequest = {
  title: string;
  description: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  /** Ask for an optional reason (stored in the security log). */
  reason?: boolean;
  /** The admin must type this word to confirm. */
  typeToConfirm?: string;
  onConfirm: (reason?: string) => Promise<unknown>;
};

/** Confirmation for one admin change at a time. */
export function ConfirmDialog({
  request,
  onClose,
}: {
  request: ConfirmRequest | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={request !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent>
        {request ? (
          <ConfirmForm
            key={request.title}
            request={request}
            onClose={onClose}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ConfirmForm({
  request,
  onClose,
}: {
  request: ConfirmRequest;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const blocked =
    request.typeToConfirm !== undefined && typed !== request.typeToConfirm;

  async function confirm() {
    setBusy(true);
    try {
      // The dialog closes first so re-auth and approval prompts can open.
      onClose();
      await request.onConfirm(reason.trim() || undefined);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!blocked && !busy) void confirm();
      }}
    >
      <DialogHeader>
        <DialogTitle>{request.title}</DialogTitle>
        <DialogDescription>{request.description}</DialogDescription>
      </DialogHeader>
      {request.reason || request.typeToConfirm ? (
        <div className="flex flex-col gap-4 p-4">
          {request.reason ? (
            <Field>
              <FieldLabel htmlFor="confirm-reason">Reason (optional)</FieldLabel>
              <Input
                id="confirm-reason"
                maxLength={200}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                autoFocus
              />
              <FieldDescription>Kept in the security log.</FieldDescription>
            </Field>
          ) : null}
          {request.typeToConfirm ? (
            <Field>
              <FieldLabel htmlFor="confirm-typed">
                Type {request.typeToConfirm} to confirm
              </FieldLabel>
              <Input
                id="confirm-typed"
                autoComplete="off"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
              />
            </Field>
          ) : null}
        </div>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant={request.destructive ? "destructive" : "default"}
          disabled={blocked || busy}
        >
          {busy ? <Spinner /> : null}
          {request.confirmLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}
