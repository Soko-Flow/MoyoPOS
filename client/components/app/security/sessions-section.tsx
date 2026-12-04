"use client";

import { useCallback, useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import {
  LaptopIcon,
  LogOutIcon,
  MonitorIcon,
  MonitorSmartphoneIcon,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogBody,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { authApi } from "@/lib/api";
import type { AuthSession } from "@/lib/api";

type Confirm = { kind: "one"; session: AuthSession } | { kind: "others" } | null;

const PLATFORMS: Record<string, string> = {
  windows: "Windows",
  macos: "macOS",
  linux: "Linux",
};

function PlatformIcon({ platform }: { platform: string | null }) {
  const Icon =
    platform === "macos"
      ? LaptopIcon
      : platform === "windows" || platform === "linux"
        ? MonitorIcon
        : MonitorSmartphoneIcon;
  return <Icon className="size-4" />;
}

const sessionName = (session: AuthSession) =>
  session.deviceName?.trim() || "Unknown device";

function details(session: AuthSession): string {
  const location = [session.city, session.country].filter(Boolean).join(", ");
  return [
    session.platform ? (PLATFORMS[session.platform] ?? session.platform) : null,
    session.appVersion ? `Moyo ${session.appVersion}` : null,
    location || null,
    session.ipAddress,
  ]
    .filter(Boolean)
    .join(" · ");
}

function lastActive(session: AuthSession): string {
  if (session.current) return "Active now";
  const at = session.lastSeenAt ?? session.createdAt;
  return `Active ${formatDistanceToNow(new Date(at), { addSuffix: true })}`;
}

export function SessionsSection({
  busy,
  run,
}: {
  busy: string | null;
  run: (key: string, task: () => Promise<void>) => Promise<void>;
}) {
  const [sessions, setSessions] = useState<AuthSession[] | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(() => {
    authApi.listSessions().then(
      (result) => {
        setSessions(result);
        setLoadError(false);
      },
      () => setLoadError(true),
    );
  }, []);

  useEffect(load, [load]);

  const others = sessions?.filter((s) => !s.current) ?? [];

  const revoke = (session: AuthSession) =>
    run(`session:${session.id}`, async () => {
      await authApi.revokeSession(session.id);
      load();
    });

  const revokeOthers = () =>
    run("sessions:others", async () => {
      await authApi.revokeOtherSessions();
      load();
    });

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-4">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          Sessions
          {sessions ? (
            <Badge variant="secondary">{sessions.length}</Badge>
          ) : loadError ? null : (
            <Skeleton className="h-5 w-6" />
          )}
        </h2>
        {others.length > 0 ? (
          <Button
            variant="outline"
            size="sm"
            disabled={busy !== null}
            onClick={() => setConfirm({ kind: "others" })}
          >
            {busy === "sessions:others" ? <Spinner /> : <LogOutIcon />}
            Sign out other sessions
          </Button>
        ) : null}
      </div>
      <p className="-mt-1 text-xs text-muted-foreground">
        Devices signed in to your account. Sign out any you don&apos;t
        recognise, then change your password.
      </p>

      <div className="divide-y border bg-card">
        {loadError ? (
          <div className="flex items-center justify-between gap-4 px-4 py-3">
            <p className="text-xs text-destructive">
              {sessions
                ? "Couldn't refresh sessions. The list below may be out of date."
                : "Couldn't load sessions."}
            </p>
            <Button variant="outline" size="sm" onClick={load}>
              Retry
            </Button>
          </div>
        ) : null}
        {sessions === null ? (
          loadError ? null : (
            <div className="flex flex-col gap-3 px-4 py-3.5">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          )
        ) : sessions.length === 0 ? (
          <p className="px-4 py-3.5 text-xs text-muted-foreground">
            No active sessions.
          </p>
        ) : (
          sessions.map((session) => (
            <div
              key={session.id}
              className="flex items-center justify-between gap-6 px-4 py-3.5"
            >
              <div className="flex min-w-0 items-start gap-3">
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center border bg-muted/40 text-muted-foreground">
                  <PlatformIcon platform={session.platform} />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <span className="truncate">{sessionName(session)}</span>
                    {session.current ? (
                      <Badge
                        variant="outline"
                        className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                      >
                        This device
                      </Badge>
                    ) : null}
                  </div>
                  {details(session) ? (
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {details(session)}
                    </p>
                  ) : null}
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {lastActive(session)}
                  </p>
                </div>
              </div>
              {session.current ? null : (
                <Button
                  variant="ghost"
                  size="sm"
                  className="shrink-0"
                  disabled={busy !== null}
                  onClick={() => setConfirm({ kind: "one", session })}
                >
                  {busy === `session:${session.id}` ? <Spinner /> : null}
                  Revoke
                </Button>
              )}
            </div>
          ))
        )}
      </div>

      <AlertDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.kind === "others"
                ? "Sign out other sessions?"
                : "Revoke this session?"}
            </AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogBody>
            <AlertDialogDescription>
              {confirm?.kind === "others"
                ? `${others.length} other ${others.length === 1 ? "device" : "devices"} will be signed out. You stay signed in here.`
                : confirm?.kind === "one"
                  ? `"${sessionName(confirm.session)}" will be signed out and need to sign in again.`
                  : null}
            </AlertDialogDescription>
          </AlertDialogBody>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const current = confirm;
                setConfirm(null);
                if (current?.kind === "others") void revokeOthers();
                else if (current?.kind === "one") void revoke(current.session);
              }}
            >
              {confirm?.kind === "others" ? "Sign out" : "Revoke"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
