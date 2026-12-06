"use client";

import { useEffect } from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { LogOutIcon, ShieldAlertIcon } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { authApi, isApiError, plansApi } from "@/lib/api";
import { messageFor } from "@/lib/messages";
import { useResource } from "@/lib/use-resource";
import { useAuth } from "@/providers/auth-provider";
import { ReauthForm, STRONG_METHODS } from "./reauth-form";

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <div className="flex w-full max-w-md flex-col gap-6">{children}</div>
    </div>
  );
}

function Loading() {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <Spinner />
    </div>
  );
}

function Heading({ title, text }: { title: string; text: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <Logo size={32} />
      <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
      <p className="text-xs leading-relaxed text-muted-foreground">{text}</p>
    </div>
  );
}

/**
 * Shows the admin pages only to a signed-in system admin with a strong
 * session. Admin routes answer 403 FORBIDDEN to anyone else and 403
 * STRONG_AUTH_REQUIRED to a session without a passkey or 2FA step.
 */
export function AdminGate({ children }: { children: ReactNode }) {
  const { status, signOut } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "signedOut") router.replace("/sign-in/");
  }, [status, router]);

  // A cheap admin route (no database) tells us which case we're in.
  const probe = useResource(status === "signedIn" ? "probe" : null, () =>
    plansApi.limits(),
  );

  if (status !== "signedIn") return <Loading />;
  if (probe.loading && !probe.data) return <Loading />;

  if (probe.error) {
    if (isApiError(probe.error, "FORBIDDEN")) {
      return (
        <Centered>
          <Heading
            title="Not a system admin"
            text="This account can't use the admin dashboard. Sign in with a system admin account."
          />
          <Button variant="outline" onClick={() => void signOut()}>
            <LogOutIcon />
            Sign out
          </Button>
        </Centered>
      );
    }
    if (isApiError(probe.error, "STRONG_AUTH_REQUIRED")) {
      return <StepUp onDone={probe.reload} onSignOut={signOut} />;
    }
    if (!isApiError(probe.error, "SIGNED_OUT")) {
      return (
        <Centered>
          <Heading title="Can't load the dashboard" text={messageFor(probe.error)} />
          <Button variant="outline" onClick={probe.reload}>
            Try again
          </Button>
        </Centered>
      );
    }
    return <Loading />;
  }

  return <>{children}</>;
}

function StepUp({
  onDone,
  onSignOut,
}: {
  onDone: () => void;
  onSignOut: () => Promise<void>;
}) {
  const methods = useResource("reauth-methods", () => authApi.reauthMethods());
  const strong =
    methods.data?.methods.filter((m) => STRONG_METHODS.includes(m)) ?? [];

  return (
    <Centered>
      <Heading
        title="Confirm it's you"
        text="Admin tools need a session confirmed with a passkey, an authenticator code or a backup code. Email codes and passwords don't count."
      />
      {methods.loading ? (
        <Spinner />
      ) : methods.error ? (
        <p className="text-xs text-destructive">{messageFor(methods.error)}</p>
      ) : strong.length === 0 ? (
        <div className="flex flex-col gap-3 border bg-card p-4 text-xs">
          <ShieldAlertIcon className="size-4" />
          <p>
            Your account has no passkey or authenticator app. Add one in the
            Moyo app (Settings → Security), then sign in here again.
          </p>
        </div>
      ) : (
        <div className="border bg-card">
          <ReauthForm
            methods={strong}
            onDone={onDone}
            footer={({ busy, canSubmit }) =>
              canSubmit ? (
                <div className="flex justify-end gap-2 border-t bg-muted/40 px-4 py-3">
                  <Button type="submit" disabled={busy}>
                    {busy ? <Spinner /> : null}
                    Confirm
                  </Button>
                </div>
              ) : null
            }
          />
        </div>
      )}
      <Button variant="ghost" onClick={() => void onSignOut()}>
        <LogOutIcon />
        Sign out
      </Button>
    </Centered>
  );
}
