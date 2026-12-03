"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { authApi } from "@/lib/api";
import type { Me } from "@/lib/api";

export default function DesktopHome() {
  const [me, setMe] = useState<Me | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    authApi
      .me()
      .then(setMe)
      .catch(() => undefined);
  }, []);

  async function signOut() {
    setSigningOut(true);
    // The guard redirects to the login page when the main process reports "signedOut".
    await authApi.logout().catch(() => setSigningOut(false));
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 p-8">
      <h1 className="text-2xl font-semibold">SokoFlow</h1>
      <p className="text-muted-foreground">
        {me ? `Signed in as ${me.name} (${me.email})` : "Loading your account…"}
      </p>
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
