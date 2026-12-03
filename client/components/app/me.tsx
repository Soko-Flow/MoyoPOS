"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { authApi } from "@/lib/api";
import type { Me } from "@/lib/api";

const MeContext = createContext<Me | null>(null);
const SetMeContext = createContext<(me: Me) => void>(() => undefined);

export function MeProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    authApi
      .me()
      .then(setMe)
      .catch(() => undefined);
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
