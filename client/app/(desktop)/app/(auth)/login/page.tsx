import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/auth/login-form";
import { absoluteUrl } from "@/lib/site";

export const metadata: Metadata = { title: "Sign in" };

const linkClass = "text-foreground underline-offset-4 hover:underline";

export default function LoginPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Sign in to your SokoFlow account.
        </p>
      </div>

      <LoginForm />

      <p className="text-center text-xs text-balance text-muted-foreground">
        By continuing, you agree to SokoFlow&apos;s{" "}
        <a
          href={absoluteUrl("/legal/terms/")}
          target="_blank"
          rel="noopener noreferrer"
          className={linkClass}
        >
          Terms of Service
        </a>{" "}
        and{" "}
        <a
          href={absoluteUrl("/legal/privacy/")}
          target="_blank"
          rel="noopener noreferrer"
          className={linkClass}
        >
          Privacy Policy
        </a>
        .
      </p>
    </div>
  );
}
