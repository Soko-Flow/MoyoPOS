"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/global/logo";
import { Spinner } from "@/components/ui/spinner";
import type { AuthState } from "@/lib/api";
import { useAuthState } from "@/providers/auth-provider";

export const ROUTES = {
  home: "/app/",
  login: "/app/login/",
} as const;

export function AuthSplash() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 animate-pulse">
      <Logo size={48} priority />
      {/* <Spinner className="size-5 text-muted-foreground" /> */}
    </div>
  );
}

function Gate({
  allowed,
  redirectTo,
  children,
}: {
  allowed: AuthState;
  redirectTo: string;
  children: React.ReactNode;
}) {
  const state = useAuthState();
  const router = useRouter();
  const mustLeave = state !== "unknown" && state !== allowed;

  useEffect(() => {
    if (mustLeave) router.replace(redirectTo);
  }, [mustLeave, redirectTo, router]);

  if (state !== allowed) return <AuthSplash />;
  return children;
}

export function RequireAuth({ children }: { children: React.ReactNode }) {
  return (
    <Gate allowed="signedIn" redirectTo={ROUTES.login}>
      {children}
    </Gate>
  );
}

export function GuestOnly({ children }: { children: React.ReactNode }) {
  return (
    <Gate allowed="signedOut" redirectTo={ROUTES.home}>
      {children}
    </Gate>
  );
}
