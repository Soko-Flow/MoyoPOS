"use client";

import { useSyncExternalStore } from "react";
import { passkeysSupported } from "@/lib/api/passkey";

const subscribe = () => () => undefined;

/** Whether this browser can run passkeys (false while prerendering). */
export function usePasskeys(): boolean {
  return useSyncExternalStore(subscribe, passkeysSupported, () => false);
}
