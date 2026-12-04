"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useWebSession } from "@/lib/web/session";
import { StaffShell } from "./fields";
import { SignInForm } from "./sign-in-form";

export function StaffSignIn() {
  const router = useRouter();
  const session = useWebSession();

  useEffect(() => {
    if (session === "signedIn") router.replace("/staff/");
  }, [session, router]);

  return (
    <StaffShell
      title="Staff sign-in"
      description="Sign in with the email and password you chose when you accepted your invitation."
    >
      <SignInForm onSignedIn={() => router.replace("/staff/")} />
    </StaffShell>
  );
}
