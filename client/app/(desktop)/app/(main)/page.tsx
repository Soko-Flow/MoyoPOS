"use client";

import { useEffect, useState } from "react";
import { TriangleAlertIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { authApi } from "@/lib/api";
import type { Me } from "@/lib/api";
import { clearSignInNotice, getSignInNotice } from "@/lib/auth-flow";
import { isApiError } from "@/lib/api";
import {
  messageFor,
  isCancelled,
  BrowserWaitHint,
} from "@/components/auth/shared";

export default function DesktopHome() {
  const [me, setMe] = useState<Me | null>(null);
  const [notice, setNotice] = useState(getSignInNotice);
  const [signingOut, setSigningOut] = useState(false);

  const [passkey, setPasskey] = useState<{ busy: boolean; message?: string }>({
    busy: false,
  });

  async function addPasskey() {
    setPasskey({ busy: true });
    try {
      const added = await authApi.addPasskey();
      setPasskey({ busy: false, message: `Passkey added (${added.name}).` });
    } catch (error) {
      if (isCancelled(error)) setPasskey({ busy: false });
      else if (isApiError(error, "REAUTH_REQUIRED"))
        setPasskey({
          busy: false,
          message:
            "Sign out and in again, then add the passkey within 10 minutes.",
        });
      else setPasskey({ busy: false, message: messageFor(error) });
    }
  }

  useEffect(() => {
    authApi
      .me()
      .then(setMe)
      .catch(() => undefined);
  }, []);

  function dismissNotice() {
    clearSignInNotice();
    setNotice(null);
  }

  async function signOut() {
    setSigningOut(true);
    clearSignInNotice();
    // The guard redirects to the login page when the main process reports "signedOut".
    await authApi.logout().catch(() => setSigningOut(false));
  }

  const left = notice?.recoveryCodesRemaining;

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 p-8">
      {left !== undefined ? (
        <Alert className="max-w-md">
          <TriangleAlertIcon />
          <AlertTitle>
            {left === 0
              ? "That was your last backup code"
              : `You have ${left} backup code${left === 1 ? "" : "s"} left`}
          </AlertTitle>
          <AlertDescription>
            Make a new set of backup codes soon so you don&apos;t get locked
            out.
            <Button
              variant="link"
              size="sm"
              className="px-0"
              onClick={dismissNotice}
            >
              Dismiss
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <h1 className="text-2xl font-semibold">SokoFlow</h1>
      <p className="text-muted-foreground">
        {me ? `Signed in as ${me.name} (${me.email})` : "Loading your account…"}
      </p>

      <Button
        size="lg"
        onClick={addPasskey}
        disabled={passkey.busy || signingOut}
      >
        {passkey.busy && <Spinner />}
        Add a passkey
      </Button>
      {passkey.busy ? <BrowserWaitHint /> : null}
      {passkey.message ? (
        <p className="text-sm text-muted-foreground">{passkey.message}</p>
      ) : null}

      <Button
        variant="outline"
        size="lg"
        onClick={signOut}
        disabled={signingOut}
      >
        {signingOut && <Spinner />}
        Sign out
      </Button>
    </div>
  );
}
