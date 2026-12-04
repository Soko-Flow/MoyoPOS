"use client";

import { useEffect, useState } from "react";
import { format, formatDistanceToNow } from "date-fns";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  RefreshCwIcon,
} from "lucide-react";
import { messageFor } from "@/components/auth/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { authApi } from "@/lib/api";
import type { ActivityItem, PageMeta } from "@/lib/api";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 10;

const METHODS: Record<string, string> = {
  PASSWORD: "password",
  GOOGLE: "Google",
  PASSKEY: "passkey",
  AUTHENTICATOR_APP: "authenticator app",
  EMAIL_OTP: "email code",
  RECOVERY_CODE: "backup code",
};

const PROVIDERS: Record<string, string> = { GOOGLE: "Google" };

const PLATFORMS: Record<string, string> = {
  windows: "Windows",
  macos: "macOS",
  linux: "Linux",
};

const str = (value: unknown) =>
  typeof value === "string" && value ? value : null;
const num = (value: unknown) => (typeof value === "number" ? value : null);
const method = (value: unknown) => {
  const key = str(value);
  return key ? (METHODS[key] ?? key.toLowerCase()) : null;
};
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function describe(item: ActivityItem): string {
  const d = item.details;
  const via = method(d.method);

  switch (item.event) {
    case "authn_login_success":
      return via
        ? `Signed in with ${via}${d.mfa ? " and two-factor" : ""}`
        : "Signed in";
    case "authn_login_successafterfail": {
      const failures = num(d.failures);
      return failures
        ? `Signed in after ${plural(failures, "failed attempt")}`
        : "Signed in after failed attempts";
    }
    case "authn_login_fail":
      return via ? `Failed sign-in with ${via}` : "Failed sign-in attempt";
    case "authn_mfa_fail":
      return via ? `Wrong ${via}` : "Wrong two-factor code";
    case "authn_mfa_lock":
      return "Two-factor locked after too many wrong codes";
    case "authn_recovery_code_used": {
      const left = num(d.remaining);
      return left === null
        ? "Backup code used"
        : `Backup code used (${left} left)`;
    }
    case "user_email_verified":
      return "Email address verified";
    case "authn_password_change":
      return "Password changed";
    case "authn_password_change_fail":
      return "Password change failed";
    case "authn_password_reset_request":
      return "Password reset requested";
    case "authn_password_reset":
      return "Password reset";
    case "authn_oauth_linked":
      return `${PROVIDERS[str(d.provider) ?? ""] ?? "Social"} account linked`;
    case "authn_oauth_unlinked":
      return `${PROVIDERS[str(d.provider) ?? ""] ?? "Social"} account unlinked`;
    case "authn_passkey_added":
      return str(d.name) ? `Passkey added: ${str(d.name)}` : "Passkey added";
    case "authn_passkey_removed":
      return str(d.name)
        ? `Passkey removed: ${str(d.name)}`
        : "Passkey removed";
    case "authn_mfa_enabled":
      return via ? `Two-factor turned on (${via})` : "Two-factor turned on";
    case "authn_mfa_disabled":
      return via ? `Two-factor turned off (${via})` : "Two-factor turned off";
    case "authn_recovery_codes_regenerated":
      return "New backup codes generated";
    case "authn_mfa_reset":
      return "Two-factor reset by support";
    case "user_suspended":
      return "Account suspended";
    case "user_reactivated":
      return "Account reactivated";
    case "authz_change":
      return "Account role changed";
    case "session_new_device": {
      const platform = str(d.platform);
      return platform
        ? `Signed in on a new ${PLATFORMS[platform] ?? platform} device`
        : "Signed in on a new device";
    }
    case "session_revoked": {
      const count = num(d.count) ?? 1;
      return count > 1
        ? `${plural(count, "session")} signed out`
        : "A session was signed out";
    }
    case "authn_token_reuse":
      return "Suspicious sign-in blocked, all sessions signed out";
    case "reauth_success":
      return via ? `Confirmed it's you with ${via}` : "Confirmed it's you";
    case "reauth_fail":
      return via ? `Failed to confirm it's you (${via})` : "Failed identity check";
    case "txn_auth_approved":
      return "Action approved";
    case "txn_auth_fail":
      return "Action approval failed";
    default:
      return item.event.replaceAll("_", " ");
  }
}

function tone(item: ActivityItem): string {
  if (item.outcome === "FAILURE" || item.level === "CRITICAL")
    return "bg-destructive";
  if (item.level === "WARN") return "bg-amber-500";
  return "bg-emerald-500";
}

export function ActivitySection() {
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState<{
    key: string;
    items: ActivityItem[];
    meta?: PageMeta;
  } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(
    null,
  );

  const key = `${page}:${reload}`;

  useEffect(() => {
    let active = true;
    authApi.activity(page, PAGE_SIZE).then(
      (result) => {
        if (active) setData({ key: `${page}:${reload}`, ...result });
      },
      (err) => {
        if (active)
          setError({ key: `${page}:${reload}`, message: messageFor(err) });
      },
    );
    return () => {
      active = false;
    };
  }, [page, reload]);

  const loading = data?.key !== key && error?.key !== key;
  const failed = !loading && error?.key === key ? error.message : null;
  const items = data?.items ?? [];
  const meta = data?.meta;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-sm font-medium">Activity</h2>
        <Button
          variant="ghost"
          size="sm"
          disabled={loading}
          onClick={() => setReload((n) => n + 1)}
        >
          <RefreshCwIcon className={cn(loading && "animate-spin")} />
          Refresh
        </Button>
      </div>
      <p className="-mt-1 text-xs text-muted-foreground">
        Sign-ins and security changes on your account. If something looks
        wrong, change your password and sign out other sessions.
      </p>

      <div className="divide-y border bg-card">
        {loading && !data ? (
          <div className="flex flex-col gap-3 px-4 py-3.5">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        ) : failed && !data ? (
          <p className="px-4 py-3.5 text-xs text-destructive">{failed}</p>
        ) : items.length === 0 ? (
          <p className="px-4 py-3.5 text-xs text-muted-foreground">
            No recent activity.
          </p>
        ) : (
          items.map((item) => {
            const where = [item.deviceName, item.location, item.ipAddress]
              .filter(Boolean)
              .join(" · ");
            return (
              <div
                key={item.id}
                className={cn(
                  "flex items-start justify-between gap-6 px-4 py-3 transition-opacity",
                  loading && "opacity-60",
                )}
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className={cn(
                      "mt-1.5 size-2 shrink-0 rounded-full",
                      tone(item),
                    )}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="truncate">{describe(item)}</span>
                      {item.current ? (
                        <Badge variant="outline" className="font-normal">
                          This device
                        </Badge>
                      ) : null}
                    </div>
                    {where ? (
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {where}
                      </p>
                    ) : null}
                  </div>
                </div>
                <time
                  dateTime={item.occurredAt}
                  title={format(new Date(item.occurredAt), "PPpp")}
                  className="shrink-0 text-xs text-muted-foreground"
                >
                  {formatDistanceToNow(new Date(item.occurredAt), {
                    addSuffix: true,
                  })}
                </time>
              </div>
            );
          })
        )}
      </div>

      {failed && data ? (
        <p className="text-xs text-destructive">{failed}</p>
      ) : null}

      {meta && meta.totalPages > 1 ? (
        <div className="flex items-center justify-between gap-4">
          <span className="text-xs text-muted-foreground">
            Page {meta.page} of {meta.totalPages} · {meta.total} events
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={loading || !meta.hasPrev}
              onClick={() => setPage(Math.max(1, meta.page - 1))}
            >
              <ChevronLeftIcon />
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={loading || !meta.hasNext}
              onClick={() => setPage(meta.page + 1)}
            >
              Next
              <ChevronRightIcon />
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
