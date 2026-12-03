"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { getAuthState, onAuthStateChange } from "@/lib/api";
import type { AuthState } from "@/lib/api";

const AuthContext = createContext<AuthState>("unknown");

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>("unknown");

  useEffect(() => {
    let live = true;
    let heard = false;

    const off = window.marketflow?.auth
      ? onAuthStateChange((next) => {
          heard = true;
          if (live) setState(next);
        })
      : undefined;

    getAuthState()
      .then((initial) => {
        if (live && !heard) setState(initial);
      })
      .catch(() => {
        if (live && !heard) setState("signedOut");
      });

    return () => {
      live = false;
      off?.();
    };
  }, []);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useAuthState(): AuthState {
  return useContext(AuthContext);
}
