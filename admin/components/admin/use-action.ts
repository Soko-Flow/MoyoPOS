"use client";

import { useCallback, useState } from "react";
import type { MaybeApproval } from "@/lib/api";
import { errorText } from "@/lib/messages";
import { useGuard } from "./guard";

type Options<T> = { success?: string | ((result: T) => string) };

/**
 * One busy/error/notice state for a page's actions, run through the guard
 * (re-auth, step-up and approvals).
 */
export function useAction() {
  const guard = useGuard();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const run = useCallback(
    async <T>(
      name: string,
      call: (approvalId?: string) => Promise<MaybeApproval<T>>,
      options: Options<T> = {},
    ): Promise<T | undefined> => {
      setBusy(name);
      setError(null);
      setNotice(null);
      try {
        const result = await guard(call);
        const { success } = options;
        if (success)
          setNotice(typeof success === "function" ? success(result) : success);
        return result;
      } catch (err) {
        setError(errorText(err));
        return undefined;
      } finally {
        setBusy(null);
      }
    },
    [guard],
  );

  const clear = useCallback(() => {
    setError(null);
    setNotice(null);
  }, []);

  return { run, busy, error, notice, clear };
}
