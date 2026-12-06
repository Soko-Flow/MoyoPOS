"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { authApi } from "@/lib/api";
import type { Me } from "@/lib/api";
import {
  getAccessToken,
  hasSession,
  onSessionChange,
  watchIdle,
  watchOtherTabs,
} from "@/lib/api/session";

export type AuthStatus = "unknown" | "signedIn" | "signedOut";

type AuthValue = {
  status: AuthStatus;
  me: Me | null;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthValue>({
  status: "unknown",
  me: null,
  signOut: async () => undefined,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("unknown");
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    let active = true;

    const loadMe = () =>
      authApi.me().then(
        (result) => {
          if (active) setMe(result);
        },
        () => undefined,
      );

    const restore = async () => {
      if (!hasSession()) {
        if (active) setStatus("signedOut");
        return;
      }
      try {
        const token = await getAccessToken();
        if (!active) return;
        setStatus(token ? "signedIn" : "signedOut");
        if (token) void loadMe();
      } catch {
        // API unreachable: keep the session and let pages show the error.
        if (active) setStatus("signedIn");
      }
    };

    const stop = onSessionChange((state) => {
      if (!active) return;
      setStatus(state);
      if (state === "signedIn") void loadMe();
      else setMe(null);
    });
    const stopTabs = watchOtherTabs();
    const stopIdle = watchIdle();
    void restore();

    return () => {
      active = false;
      stop();
      stopTabs();
      stopIdle();
    };
  }, []);

  const signOut = useCallback(() => authApi.logout(), []);

  return (
    <AuthContext.Provider value={{ status, me, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
