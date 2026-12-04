"use client";

import { Dialog, DialogContent } from "@/components/ui/dialog";
import type { ReauthMethod } from "@/lib/api";
import { ReauthForm } from "./reauth-form";

export function ReauthDialog({
  methods,
  onDone,
  onCancel,
}: {
  methods: ReauthMethod[] | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog
      open={methods !== null}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogContent>
        {methods ? (
          <ReauthForm methods={methods} onDone={onDone} onCancel={onCancel} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
