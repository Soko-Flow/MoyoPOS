import type { Metadata } from "next";
import { RegisterForm } from "@/components/auth/register-form";
import { absoluteUrl } from "@/lib/site";

export const metadata: Metadata = { title: "Create account" };

const linkClass = "text-foreground underline-offset-4 hover:underline";

export default function RegisterPage() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Create your account
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Set up MarketFlow for your business in a few minutes.
        </p>
      </div>

      <RegisterForm />

      <p className="text-center text-xs text-balance text-muted-foreground">
        By creating an account, you agree to MarketFlow&apos;s{" "}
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
