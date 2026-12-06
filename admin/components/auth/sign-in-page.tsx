"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/logo";
import { Spinner } from "@/components/ui/spinner";
import { useAuth } from "@/providers/auth-provider";
import { SignInForm } from "./sign-in-form";

export function SignInPage() {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "signedIn") router.replace("/");
  }, [status, router]);

  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <div className="flex w-full max-w-sm flex-col gap-8">
        <div className="flex items-center gap-2.5">
          <Logo size={32} />
          <div className="flex flex-col">
            <span className="text-sm font-semibold tracking-tight">Moyo</span>
            <span className="text-xs text-muted-foreground">Admin</span>
          </div>
        </div>
        {status === "signedOut" ? (
          <SignInForm />
        ) : (
          <div className="flex justify-center py-10">
            <Spinner />
          </div>
        )}
      </div>
    </div>
  );
}
