"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BanIcon,
  KeyRoundIcon,
  LogOutIcon,
  RotateCcwIcon,
  ShieldIcon,
  ShieldOffIcon,
  Trash2Icon,
} from "lucide-react";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import type { ConfirmRequest } from "@/components/admin/confirm-dialog";
import { EventsTable } from "@/components/admin/events-table";
import {
  Details,
  Feedback,
  LoadError,
  Mono,
  Page,
  Pager,
  Row,
  Section,
  StatusBadge,
} from "@/components/admin/parts";
import { useAction } from "@/components/admin/use-action";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usersApi } from "@/lib/api";
import type { AdminUserDetail } from "@/lib/api";
import { formatDateTime, humanize } from "@/lib/format";
import { useResource } from "@/lib/use-resource";
import { useAuth } from "@/providers/auth-provider";

export function UserDetail() {
  const id = useSearchParams().get("id") ?? "";
  const user = useResource(id ? `user:${id}` : null, () => usersApi.get(id));
  const [eventsPage, setEventsPage] = useState(1);
  const events = useResource(id ? `events:${id}:${eventsPage}` : null, () =>
    usersApi.events(id, { page: eventsPage, limit: 20 }),
  );

  if (!id) {
    return (
      <Page title="User" back={{ href: "/users/", label: "Users" }}>
        <p className="text-xs text-muted-foreground">No user selected.</p>
      </Page>
    );
  }

  const data = user.data;

  return (
    <Page
      title={data?.name ?? (user.loading ? <Skeleton className="h-6 w-48" /> : "User")}
      description={data?.email}
      back={{ href: "/users/", label: "Users" }}
      wide
    >
      {user.error ? <LoadError error={user.error} onRetry={user.reload} /> : null}
      {data ? (
        <UserBody
          user={data}
          onChanged={() => {
            user.reload();
            events.reload();
          }}
        />
      ) : null}

      <Section
        title="Security events"
        description="Everything recorded for this account, newest first."
        bare
      >
        {events.error ? (
          <LoadError error={events.error} onRetry={events.reload} />
        ) : null}
        <EventsTable
          events={events.data?.items ?? []}
          loading={events.loading}
          showUser={false}
        />
        <Pager
          meta={events.data?.meta}
          loading={events.loading}
          onPage={setEventsPage}
        />
      </Section>
    </Page>
  );
}

function UserBody({
  user,
  onChanged,
}: {
  user: AdminUserDetail;
  onChanged: () => void;
}) {
  const router = useRouter();
  const { me } = useAuth();
  const self = me?.id === user.id;
  const action = useAction();
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);

  const done = (result: unknown) => {
    if (result !== undefined) onChanged();
  };

  const suspend = () =>
    setConfirm({
      title: "Suspend this account?",
      description: `${user.email} is signed out everywhere and can't sign in until you reactivate the account.`,
      confirmLabel: "Suspend",
      destructive: true,
      reason: true,
      onConfirm: async (reason) =>
        done(
          await action.run("suspend", () => usersApi.suspend(user.id, reason), {
            success: (r) =>
              `Account suspended. ${r.revokedSessions} session(s) ended.`,
          }),
        ),
    });

  const reactivate = async () =>
    done(
      await action.run("reactivate", () => usersApi.reactivate(user.id), {
        success: "Account reactivated.",
      }),
    );

  const revoke = () =>
    setConfirm({
      title: "Sign out every session?",
      description: `Every device signed in as ${user.email} is signed out now.`,
      confirmLabel: "Sign out all",
      destructive: true,
      onConfirm: async () =>
        done(
          await action.run("revoke", () => usersApi.revokeSessions(user.id), {
            success: (r) => `${r.revoked} session(s) signed out.`,
          }),
        ),
    });

  const resetMfa = () =>
    setConfirm({
      title: "Turn off two-factor sign-in?",
      description:
        "Removes the authenticator app, email codes and backup codes. Only do this after confirming the person's identity another way. Needs your approval.",
      confirmLabel: "Turn off 2FA",
      destructive: true,
      reason: true,
      onConfirm: async (reason) =>
        done(
          await action.run(
            "mfa",
            (approvalId) => usersApi.resetMfa(user.id, { reason, approvalId }),
            { success: "Two-factor sign-in turned off. The user was emailed." },
          ),
        ),
    });

  const toggleAdmin = () => {
    const makeAdmin = user.role === null;
    setConfirm({
      title: makeAdmin ? "Make this user a system admin?" : "Remove admin role?",
      description: makeAdmin
        ? `${user.email} will manage the whole system: users, plans, payments and messages. Needs your approval.`
        : `${user.email} loses access to the admin dashboard. Needs your approval.`,
      confirmLabel: makeAdmin ? "Make admin" : "Remove admin",
      destructive: !makeAdmin,
      onConfirm: async () =>
        done(
          await action.run(
            "role",
            (approvalId) =>
              usersApi.setRole(
                user.id,
                makeAdmin ? "SYSTEM_ADMIN" : null,
                approvalId,
              ),
            { success: makeAdmin ? "Now a system admin." : "Admin role removed." },
          ),
        ),
    });
  };

  const remove = () =>
    setConfirm({
      title: "Delete this account for good?",
      description: `Deletes ${user.email} with its sessions, passkeys, 2FA and linked accounts. Security events stay. This can't be undone. Needs your approval.`,
      confirmLabel: "Delete account",
      destructive: true,
      reason: true,
      typeToConfirm: "DELETE",
      onConfirm: async (reason) => {
        const result = await action.run("delete", (approvalId) =>
          usersApi.remove(user.id, { reason, approvalId }),
        );
        if (result) router.replace("/users/");
      },
    });

  const busy = action.busy !== null;
  const suspended = user.status === "SUSPENDED";

  return (
    <>
      <Feedback error={action.error} notice={action.notice} />

      {self ? (
        <p className="text-xs text-muted-foreground">
          This is your own account. Change it from the Moyo app&apos;s settings.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {suspended ? (
            <Button variant="outline" onClick={() => void reactivate()} disabled={busy}>
              <RotateCcwIcon />
              Reactivate
            </Button>
          ) : (
            <Button variant="outline" onClick={suspend} disabled={busy}>
              <BanIcon />
              Suspend
            </Button>
          )}
          <Button
            variant="outline"
            onClick={revoke}
            disabled={busy || user.sessions.length === 0}
          >
            <LogOutIcon />
            Sign out everywhere
          </Button>
          <Button
            variant="outline"
            onClick={resetMfa}
            disabled={busy || !user.mfa.enabled}
          >
            <KeyRoundIcon />
            Turn off 2FA
          </Button>
          <Button variant="outline" onClick={toggleAdmin} disabled={busy}>
            {user.role ? <ShieldOffIcon /> : <ShieldIcon />}
            {user.role ? "Remove admin" : "Make admin"}
          </Button>
          <Button variant="destructive" onClick={remove} disabled={busy}>
            <Trash2Icon />
            Delete
          </Button>
        </div>
      )}

      <Section title="Account">
        <Details
          items={[
            { label: "Status", value: <StatusBadge value={user.status} /> },
            {
              label: "Role",
              value: user.role ? (
                <StatusBadge value={user.role} label="System admin" />
              ) : (
                "None"
              ),
            },
            { label: "Email verified", value: formatDateTime(user.emailVerifiedAt) },
            { label: "Password", value: user.hasPassword ? "Set" : "None" },
            { label: "Created", value: formatDateTime(user.createdAt) },
            { label: "Updated", value: formatDateTime(user.updatedAt) },
            { label: "User id", value: <Mono>{user.id}</Mono> },
          ]}
        />
      </Section>

      <div className="grid gap-8 lg:grid-cols-2">
        <Section title="Two-factor sign-in">
          <Row label="Status">
            <StatusBadge
              value={user.mfa.enabled ? "ACTIVE" : "DRAFT"}
              label={user.mfa.enabled ? "On" : "Off"}
            />
          </Row>
          {user.mfa.methods.map((m) => (
            <Row
              key={m.type}
              label={humanize(m.type)}
              description={`Turned on ${formatDateTime(m.verifiedAt)}`}
            >
              On
            </Row>
          ))}
          {user.mfa.enabled ? (
            <Row label="Backup codes left">{user.mfa.recoveryCodesRemaining}</Row>
          ) : null}
        </Section>

        <Section title="Linked accounts">
          {user.linkedAccounts.length === 0 ? (
            <Row label="None">—</Row>
          ) : (
            user.linkedAccounts.map((a) => (
              <Row
                key={a.provider}
                label={humanize(a.provider)}
                description={`Linked ${formatDateTime(a.createdAt)}`}
              >
                Linked
              </Row>
            ))
          )}
        </Section>
      </div>

      <Section title={`Passkeys (${user.passkeys.length})`}>
        {user.passkeys.length === 0 ? (
          <Row label="No passkeys">—</Row>
        ) : (
          user.passkeys.map((p) => (
            <Row
              key={p.id}
              label={p.deviceName ?? "Passkey"}
              description={`Added ${formatDateTime(p.createdAt)}`}
            >
              Last used {formatDateTime(p.lastUsedAt)}
            </Row>
          ))
        )}
      </Section>

      <Section title={`Active sessions (${user.sessions.length})`}>
        {user.sessions.length === 0 ? (
          <Row label="No active sessions">—</Row>
        ) : (
          user.sessions.map((s) => (
            <Row
              key={s.id}
              label={s.deviceName ?? "Unknown device"}
              description={`${humanize(s.authMethod)} · ${[s.city, s.country].filter(Boolean).join(", ") || "Unknown place"} · ${s.ipAddress ?? "no IP"} · signed in ${formatDateTime(s.createdAt)}`}
            >
              Last seen {formatDateTime(s.lastSeenAt)}
            </Row>
          ))
        )}
      </Section>

      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
