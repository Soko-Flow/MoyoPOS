"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { authApi } from "@/lib/api";
import type { Me } from "@/lib/api";

const MeContext = createContext<Me | null>(null);
const SetMeContext = createContext<(me: Me) => void>(() => undefined);

export function MeProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = (attempt: number) => {
      authApi.me().then(
        (result) => {
          if (active) setMe(result);
        },
        () => {
          if (!active) return;
          const delay = Math.min(30_000, 1000 * 2 ** attempt);
          timer = setTimeout(() => load(attempt + 1), delay);
        },
      );
    };
    load(0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, []);

  return (
    <SetMeContext.Provider value={setMe}>
      <MeContext.Provider value={me}>{children}</MeContext.Provider>
    </SetMeContext.Provider>
  );
}

export function useMe(): Me | null {
  return useContext(MeContext);
}

/** Replaces the signed-in user everywhere in the shell (e.g. after a rename). */
export function useSetMe(): (me: Me) => void {
  return useContext(SetMeContext);
}
