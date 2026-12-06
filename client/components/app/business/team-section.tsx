"use client";

import { useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import {
  MailIcon,
  PencilIcon,
  RefreshCwIcon,
  SendIcon,
  Trash2Icon,
  UserPlusIcon,
  UsersIcon,
  XIcon,
} from "lucide-react";
import {
  can,
  canManageRole,
  roleLabel,
} from "@/components/app/business/business-parts";
import {
  assignableRoles,
  EditMemberForm,
  InviteForm,
} from "@/components/app/business/member-forms";
import { useMe } from "@/components/app/me";
import {
  isPlanError,
  PlanNotice,
  planUsage,
  UpgradeButton,
  UsageLine,
} from "@/components/app/business/plan-notice";
import { ReauthDialog } from "@/components/app/security/reauth-dialog";
import {
  needsReauth,
  reauthMethodsFrom,
} from "@/components/app/security/reauth-form";
import { messageFor } from "@/components/auth/shared";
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
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { companiesApi } from "@/lib/api";
import type {
  ApiError,
  Company,
  Establishment,
  Invitation,
  Member,
  MemberLocation,
  ReauthMethod,
  Subscription,
} from "@/lib/api";
import { cn } from "@/lib/utils";

type Data = {
  key: string;
  members: Member[];
  invitations: Invitation[];
  locations: Establishment[];
};

type Editing = { kind: "invite" } | { kind: "edit"; member: Member } | null;
type Reauth = { methods: ReauthMethod[]; retry: () => void } | null;

const placesText = (all: boolean, places: MemberLocation[]) =>
  all ? "All locations" : places.map((p) => p.name).join(", ") || "No location";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

export function TeamSection({
  company,
  subscription,
}: {
  company: Company;
  subscription?: Subscription | null;
}) {
  const me = useMe();
  const [nonce, setNonce] = useState(0);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(
    null,
  );
  const [editing, setEditing] = useState<Editing>(null);
  const [removing, setRemoving] = useState<Member | null>(null);
  const [reauth, setReauth] = useState<Reauth>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [planError, setPlanError] = useState<unknown>(null);

  const key = `${company.id}:${nonce}`;
  const reload = () => setNonce((n) => n + 1);

  useEffect(() => {
    let active = true;
    Promise.all([
      companiesApi.members(company.id),
      companiesApi.invitations(company.id),
      companiesApi.establishments(company.id),
    ]).then(
      ([members, invitations, locations]) => {
        if (active) setData({ key, members, invitations, locations });
      },
      (err) => {
        if (active) setError({ key, message: messageFor(err) });
      },
    );
    return () => {
      active = false;
    };
  }, [key, company.id]);

  const loading = data?.key !== key && error?.key !== key;
  const failed = !loading && error?.key === key ? error.message : null;
  const canInvite = assignableRoles(company).length > 0;

  const askReauth = (err: ApiError, retry: () => void) =>
    setReauth({ methods: reauthMethodsFrom(err), retry });

  async function run(id: string, task: () => Promise<string | null>) {
    setBusy(id);
    setActionError(null);
    setPlanError(null);
    setNotice(null);
    try {
      setNotice(await task());
      reload();
    } catch (err) {
      if (needsReauth(err)) askReauth(err, () => void run(id, task));
      else if (isPlanError(err)) setPlanError(err);
      else setActionError(messageFor(err));
    } finally {
      setBusy(null);
    }
  }

  const resend = (invitation: Invitation) =>
    run(`resend:${invitation.id}`, async () => {
      const sent = await companiesApi.resendInvitation(
        company.id,
        invitation.id,
      );
      return sent.emailQueued
        ? `Sent a new invitation to ${invitation.email}. The old link no longer works.`
        : "The invitation was renewed, but the email couldn't be sent. Try again in a moment.";
    });

  const cancel = (invitation: Invitation) =>
    run(`cancel:${invitation.id}`, async () => {
      await companiesApi.cancelInvitation(company.id, invitation.id);
      return `Cancelled the invitation for ${invitation.email}.`;
    });

  const remove = (member: Member) =>
    run(`remove:${member.id}`, async () => {
      await companiesApi.removeMember(company.id, member.id);
      return `${member.name} was removed from ${company.name}.`;
    });

  const members = data?.members ?? [];
  const invitations = data?.invitations ?? [];
  // Pending invitations take a seat until they expire, like on the server.
  const usage = planUsage(
    subscription,
    "members",
    members.length + invitations.filter((i) => !i.expired).length,
  );
  const full = usage.full;

  return (
    <section className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-medium">Team</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Everyone who works for {company.name}, their role and where they
              work.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              disabled={loading}
              onClick={reload}
              aria-label="Refresh"
            >
              <RefreshCwIcon className={cn(loading && "animate-spin")} />
            </Button>
            {/* At the plan's limit, inviting would only fail: offer the
                upgrade instead (owners), or nothing (the line below says
                why). */}
            {canInvite && data && full ? (
              can(company, "billing.manage") ? (
                <UpgradeButton company={company} />
              ) : null
            ) : canInvite ? (
              <Button
                size="sm"
                disabled={!data}
                onClick={() => setEditing({ kind: "invite" })}
              >
                <UserPlusIcon />
                Invite
              </Button>
            ) : null}
          </div>
        </div>

        {data ? (
          <UsageLine
            company={company}
            usage={usage}
            noun={{ one: "team member", many: "team members" }}
          />
        ) : null}

        {notice ? (
          <p className="border bg-muted/40 px-3 py-2 text-xs">{notice}</p>
        ) : null}
        {actionError ? (
          <p className="text-xs text-destructive">{actionError}</p>
        ) : null}
        {planError ? <PlanNotice company={company} error={planError} /> : null}

        {loading && !data ? (
          <div className="flex flex-col gap-3 border bg-card px-4 py-3.5">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        ) : failed && !data ? (
          <p className="border bg-card px-4 py-3.5 text-xs text-destructive">
            {failed}
          </p>
        ) : (
          <div
            className={cn(
              "divide-y border bg-card transition-opacity",
              loading && "opacity-60",
            )}
          >
            {members.map((member) => {
              const self = member.userId === me?.id;
              const manage = !self && canManageRole(company.role, member.role);
              return (
                <div
                  key={member.id}
                  className="flex items-center justify-between gap-6 px-4 py-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center border bg-muted/40 text-xs font-medium">
                      {initials(member.name)}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="truncate">{member.name}</span>
                        {self ? (
                          <span className="text-xs text-muted-foreground">
                            (you)
                          </span>
                        ) : null}
                        <Badge variant="outline" className="font-normal">
                          {roleLabel(member.role)}
                        </Badge>
                        {!member.hasPin ? (
                          <Badge variant="secondary" className="font-normal">
                            No PIN
                          </Badge>
                        ) : null}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {[
                          member.email,
                          member.phone,
                          placesText(
                            member.allEstablishments,
                            member.establishments,
                          ),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                  </div>
                  {manage ? (
                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setEditing({ kind: "edit", member })}
                      >
                        <PencilIcon />
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove ${member.name}`}
                        disabled={busy === `remove:${member.id}`}
                        onClick={() => setRemoving(member)}
                      >
                        <Trash2Icon />
                      </Button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {data ? (
        <div className="flex flex-col gap-3">
          <div>
            <h2 className="text-sm font-medium">Pending invitations</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Links expire after 7 days. Sending again makes a new link.
            </p>
          </div>
          {invitations.length === 0 ? (
            <Empty className="border border-dashed">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <UsersIcon />
                </EmptyMedia>
                <EmptyTitle>No pending invitations</EmptyTitle>
                <EmptyDescription>
                  Invite your cashiers, waiters and managers by email.
                </EmptyDescription>
              </EmptyHeader>
              {canInvite && !full ? (
                <EmptyContent>
                  <Button onClick={() => setEditing({ kind: "invite" })}>
                    <UserPlusIcon />
                    Invite
                  </Button>
                </EmptyContent>
              ) : null}
            </Empty>
          ) : (
            <div className="divide-y border bg-card">
              {invitations.map((invitation) => {
                const manage = canManageRole(company.role, invitation.role);
                const when = invitation.expired
                  ? "Expired"
                  : `Expires ${formatDistanceToNow(new Date(invitation.expiresAt), { addSuffix: true })}`;
                return (
                  <div
                    key={invitation.id}
                    className="flex items-center justify-between gap-6 px-4 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex size-9 shrink-0 items-center justify-center border bg-muted/40">
                        <MailIcon className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="truncate">{invitation.email}</span>
                          <Badge variant="outline" className="font-normal">
                            {roleLabel(invitation.role)}
                          </Badge>
                          {invitation.expired ? (
                            <Badge
                              variant="destructive"
                              className="font-normal"
                            >
                              Expired
                            </Badge>
                          ) : null}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {[
                            placesText(
                              invitation.allEstablishments,
                              invitation.establishments,
                            ),
                            invitation.invitedBy
                              ? `Invited by ${invitation.invitedBy.name}`
                              : null,
                            invitation.expired ? null : when,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                    </div>
                    {manage ? (
                      <div className="flex shrink-0 items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busy === `resend:${invitation.id}`}
                          onClick={() => void resend(invitation)}
                        >
                          <SendIcon />
                          Send again
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Cancel the invitation for ${invitation.email}`}
                          disabled={busy === `cancel:${invitation.id}`}
                          onClick={() => void cancel(invitation)}
                        >
                          <XIcon />
                        </Button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      <Dialog
        open={editing !== null && reauth === null}
        onOpenChange={(open) => !open && setEditing(null)}
      >
        <DialogContent>
          {editing?.kind === "invite" && data ? (
            <InviteForm
              company={company}
              locations={data.locations}
              onCancel={() => setEditing(null)}
              onReauth={askReauth}
              onInvited={(emailQueued) => {
                setEditing(null);
                setNotice(
                  emailQueued
                    ? "Invitation sent."
                    : "The invitation was saved, but the email couldn't be sent. Use Send again.",
                );
                reload();
              }}
            />
          ) : editing?.kind === "edit" && data ? (
            <EditMemberForm
              key={editing.member.id}
              company={company}
              locations={data.locations}
              member={editing.member}
              onCancel={() => setEditing(null)}
              onReauth={askReauth}
              onSaved={() => {
                setEditing(null);
                reload();
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <ReauthDialog
        methods={reauth?.methods ?? null}
        onCancel={() => setReauth(null)}
        onDone={() => {
          const retry = reauth?.retry;
          setReauth(null);
          retry?.();
        }}
      />

      <AlertDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing?.name}?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogBody>
            <AlertDialogDescription>
              {removing?.name} won&apos;t be able to work for {company.name}{" "}
              anymore. If this is their only business on Moyo, their Moyo
              account is deleted too. This can&apos;t be undone. Their past work
              stays in the activity log.
            </AlertDialogDescription>
          </AlertDialogBody>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const current = removing;
                setRemoving(null);
                if (current) void remove(current);
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
