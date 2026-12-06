"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import {
  ApiError,
  authApi,
  cancelled,
  isApiError,
  isApprovalPending,
} from "@/lib/api";
import type { Approval, MaybeApproval, ReauthMethod } from "@/lib/api";
import { ApprovalDialog } from "./approval-dialog";
import { ReauthForm, reauthMethodsFrom, STRONG_METHODS } from "./reauth-form";

type Prompt =
  | { kind: "reauth"; methods: ReauthMethod[]; strong: boolean }
  | { kind: "approval"; approval: Approval };

type Call<T> = (approvalId?: string) => Promise<MaybeApproval<T>>;
type Guard = <T>(call: Call<T>) => Promise<T>;

const GuardContext = createContext<Guard | null>(null);

/**
 * Runs an admin change and handles what the server may ask on the way:
 * 403 REAUTH_REQUIRED (confirm it's you, then repeat), 403
 * STRONG_AUTH_REQUIRED (step up with a passkey or authenticator, then repeat)
 * and 202 { approvalRequired } (approve, then repeat with approvalId).
 */
export function GuardProvider({ children }: { children: React.ReactNode }) {
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const ask = useCallback(
    (next: Prompt) =>
      new Promise<boolean>((resolve) => {
        resolver.current?.(false);
        resolver.current = resolve;
        setPrompt(next);
      }),
    [],
  );

  const answer = useCallback((ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setPrompt(null);
  }, []);

  const guard = useCallback(
    async function run<T>(call: Call<T>): Promise<T> {
      let approvalId: string | undefined;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        let result: MaybeApproval<T>;
        try {
          result = await call(approvalId);
        } catch (err) {
          if (isApiError(err, "REAUTH_REQUIRED")) {
            const methods = reauthMethodsFrom(err.details);
            if (!(await ask({ kind: "reauth", methods, strong: false })))
              throw cancelled();
            continue;
          }
          if (isApiError(err, "STRONG_AUTH_REQUIRED")) {
            const { methods } = await authApi.reauthMethods();
            const strong = methods.filter((m) => STRONG_METHODS.includes(m));
            if (!(await ask({ kind: "reauth", methods: strong, strong: true })))
              throw cancelled();
            continue;
          }
          throw err;
        }
        if (isApprovalPending(result)) {
          if (!(await ask({ kind: "approval", approval: result.approval })))
            throw cancelled();
          approvalId = result.approval.id;
          continue;
        }
        return result;
      }
      throw new ApiError({
        status: 0,
        code: "UNKNOWN",
        message: "The server kept asking for confirmation.",
      });
    },
    [ask],
  );

  return (
    <GuardContext.Provider value={guard}>
      {children}
      <Dialog
        open={prompt?.kind === "reauth"}
        onOpenChange={(open) => {
          if (!open) answer(false);
        }}
      >
        <DialogContent>
          {prompt?.kind === "reauth" ? (
            <>
              <DialogHeader>
                <DialogTitle>Confirm it&apos;s you</DialogTitle>
                <DialogDescription>
                  {prompt.strong
                    ? "Admin tools need a passkey, an authenticator code or a backup code in this session."
                    : "For your security, confirm your identity before making this change."}
                </DialogDescription>
              </DialogHeader>
              <ReauthForm
                methods={prompt.methods}
                onDone={() => answer(true)}
                footer={({ busy, canSubmit }) => (
                  <DialogFooter>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => answer(false)}
                    >
                      Cancel
                    </Button>
                    {canSubmit ? (
                      <Button type="submit" disabled={busy}>
                        {busy ? <Spinner /> : null}
                        Confirm
                      </Button>
                    ) : null}
                  </DialogFooter>
                )}
              />
            </>
          ) : null}
        </DialogContent>
      </Dialog>
      <ApprovalDialog
        approval={prompt?.kind === "approval" ? prompt.approval : null}
        onDone={() => answer(true)}
        onCancel={() => answer(false)}
      />
    </GuardContext.Provider>
  );
}

export function useGuard(): Guard {
  const guard = useContext(GuardContext);
  if (!guard) throw new Error("useGuard needs GuardProvider");
  return guard;
}
