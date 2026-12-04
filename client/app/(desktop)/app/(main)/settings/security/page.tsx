"use client";

import { useCallback, useEffect, useState } from "react";
import { format } from "date-fns";
import {
  CircleAlertIcon,
  FingerprintIcon,
  KeyRoundIcon,
  LinkIcon,
  MailIcon,
  PencilIcon,
  PowerOffIcon,
  SmartphoneIcon,
  Trash2Icon,
  UnlinkIcon,
} from "lucide-react";
import { useMe } from "@/components/app/me";
import { ActivitySection } from "@/components/app/security/activity-section";
import { AuthenticatorDialog } from "@/components/app/security/authenticator-dialog";
import { ChangePasswordDialog } from "@/components/app/security/change-password-dialog";
import { EmailMfaDialog } from "@/components/app/security/email-mfa-dialog";
import { MfaProofDialog } from "@/components/app/security/mfa-proof-dialog";
import type { ProofAction } from "@/components/app/security/mfa-proof-dialog";
import { ReauthDialog } from "@/components/app/security/reauth-dialog";
import { SessionsSection } from "@/components/app/security/sessions-section";
import {
  needsReauth,
  reauthMethodsFrom,
} from "@/components/app/security/reauth-form";
import {
  BrowserWaitHint,
  GoogleIcon,
  isCancelled,
  messageFor,
} from "@/components/auth/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ApiError, authApi } from "@/lib/api";
import type {
  LinkedAccount,
  MfaStatus,
  Passkey,
  ReauthMethod,
  SocialProvider,
} from "@/lib/api";
import { absoluteUrl } from "@/lib/site";

type OpenDialog = "authenticator" | "email" | "password" | null;

type Confirm =
  | { kind: "remove-passkey"; passkey: Passkey }
  | { kind: "unlink"; provider: SocialProvider; name: string }
  | null;

type Reauth = { methods: ReauthMethod[]; retry: () => void } | null;

const PROVIDERS: { id: SocialProvider; name: string; icon: React.ReactNode }[] =
  [{ id: "GOOGLE", name: "Google", icon: <GoogleIcon /> }];

const formatDate = (value: string | null) =>
  value ? format(new Date(value), "MMM d, yyyy") : "—";

export default function SecuritySettingsPage() {
  const me = useMe();

  const [mfa, setMfa] = useState<MfaStatus | null>(null);
  const [passkeys, setPasskeys] = useState<Passkey[] | null>(null);
  const [linked, setLinked] = useState<LinkedAccount[] | null>(null);

  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [proof, setProof] = useState<ProofAction | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [reauth, setReauth] = useState<Reauth>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadErrors, setLoadErrors] = useState<
    Partial<Record<"mfa" | "passkeys" | "linked", string>>
  >({});

  const loaded = useCallback(
    (key: "mfa" | "passkeys" | "linked", err?: unknown) =>
      setLoadErrors((current) => ({
        ...current,
        [key]: err === undefined ? undefined : messageFor(err),
      })),
    [],
  );

  const loadMfa = useCallback(() => {
    authApi.mfaStatus().then(
      (value) => {
        setMfa(value);
        loaded("mfa");
      },
      (err) => loaded("mfa", err),
    );
  }, [loaded]);
  const loadPasskeys = useCallback(() => {
    authApi.listPasskeys().then(
      (value) => {
        setPasskeys(value);
        loaded("passkeys");
      },
      (err) => loaded("passkeys", err),
    );
  }, [loaded]);
  const loadLinked = useCallback(() => {
    authApi.listLinkedAccounts().then(
      (value) => {
        setLinked(value);
        loaded("linked");
      },
      (err) => loaded("linked", err),
    );
  }, [loaded]);

  useEffect(() => {
    loadMfa();
    loadPasskeys();
    loadLinked();
  }, [loadMfa, loadPasskeys, loadLinked]);

  async function run(key: string, task: () => Promise<void>): Promise<void> {
    setBusy(key);
    setError(null);
    try {
      await task();
    } catch (err) {
      if (needsReauth(err)) {
        setReauth({
          methods: reauthMethodsFrom(err),
          retry: () => void run(key, task),
        });
      } else if (!isCancelled(err)) {
        setError(messageFor(err));
      }
    } finally {
      setBusy(null);
    }
  }

  const addPasskey = () =>
    run("add-passkey", async () => {
      await authApi.addPasskey();
      loadPasskeys();
    });

  const removePasskey = (passkey: Passkey) =>
    run(`remove-passkey:${passkey.id}`, async () => {
      await authApi.removePasskey(passkey.id);
      loadPasskeys();
    });

  const linkGoogle = () =>
    run("link:GOOGLE", async () => {
      const info = await authApi.reauthInfo();
      if (!info.fresh) {
        throw new ApiError({
          status: 403,
          code: "REAUTH_REQUIRED",
          message: "Confirm it's you to continue",
          details: { methods: info.methods },
        });
      }
      await authApi.linkGoogle();
      loadLinked();
    });

  const unlink = (provider: SocialProvider) =>
    run(`unlink:${provider}`, async () => {
      await authApi.unlinkAccount(provider);
      loadLinked();
    });

  const mfaActive = mfa?.enabled ?? false;
  const socialActive = (linked?.length ?? 0) > 0;
  const closeDialog = (open: boolean) => {
    if (!open) setDialog(null);
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-6 py-10">
      <div>
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">
            Authentication
          </h1>
          <a
            href={absoluteUrl("/legal/support/")}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-6 items-center border px-2 text-xs transition-colors hover:bg-muted"
          >
            Help
          </a>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage your password, passkeys and two-factor authentication to keep
          your account secure.
        </p>
      </div>

      {error ? (
        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Section
        title="Two-factor authentication"
        badge={
          mfa ? (
            <StatusBadge
              active={mfaActive}
              activeLabel="Active"
              inactiveLabel="Inactive"
            />
          ) : (
            <Skeleton className="h-5 w-14" />
          )
        }
      >
        {loadErrors.mfa ? (
          <LoadError message={loadErrors.mfa} onRetry={loadMfa} />
        ) : null}
        <Row
          label={
            <span className="flex items-center gap-2">
              Authenticator app
              {mfa?.authenticatorApp.enabled ? (
                <StatusBadge active activeLabel="On" inactiveLabel="Off" />
              ) : null}
            </span>
          }
          description="Use a 6-digit code from an app like Google Authenticator or Microsoft Authenticator."
        >
          {mfa?.authenticatorApp.enabled ? (
            <Button variant="outline" onClick={() => setProof("disable-app")}>
              <PowerOffIcon />
              Turn off
            </Button>
          ) : (
            <Button
              variant="outline"
              disabled={!mfa}
              onClick={() => setDialog("authenticator")}
            >
              <SmartphoneIcon />
              Set up
            </Button>
          )}
        </Row>
        <Row
          label={
            <span className="flex items-center gap-2">
              Email codes
              {mfa?.email.enabled ? (
                <StatusBadge active activeLabel="On" inactiveLabel="Off" />
              ) : null}
            </span>
          }
          description="Receive a sign-in code by email as a two-factor authentication method."
        >
          {mfa?.email.enabled ? (
            <Button variant="outline" onClick={() => setProof("disable-email")}>
              <PowerOffIcon />
              Turn off
            </Button>
          ) : (
            <Button
              variant="outline"
              disabled={!mfa}
              onClick={() => setDialog("email")}
            >
              <MailIcon />
              Enable
            </Button>
          )}
        </Row>
        <Row
          label="Backup codes"
          description={
            mfaActive
              ? `${mfa?.recoveryCodesRemaining ?? 0} unused ${mfa?.recoveryCodesRemaining === 1 ? "code" : "codes"} left. Each code works once if you can't use your phone or email.`
              : "One-time codes for when you can't use your phone or email. Available once two-factor authentication is on."
          }
        >
          <Button
            variant="outline"
            disabled={!mfaActive}
            onClick={() => setProof("recovery-codes")}
          >
            <KeyRoundIcon />
            Generate
          </Button>
        </Row>
      </Section>

      <Section title="Password & login">
        <Row
          label="Password"
          description="Change your password any time. This doesn't affect your two-factor authentication."
        >
          <Button variant="outline" onClick={() => setDialog("password")}>
            <PencilIcon />
            Change password
          </Button>
        </Row>

        <div className="flex flex-col gap-3 px-4 py-3.5">
          <div className="flex items-center justify-between gap-6">
            <div className="min-w-0">
              <div className="text-sm font-medium">Passkeys</div>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Sign in with your fingerprint, face or device PIN instead of a
                password.
              </p>
            </div>
            <Button
              variant="outline"
              className="shrink-0"
              disabled={busy !== null}
              onClick={() => void addPasskey()}
            >
              {busy === "add-passkey" ? <Spinner /> : <FingerprintIcon />}
              Add passkey
            </Button>
          </div>
          {busy === "add-passkey" ? <BrowserWaitHint /> : null}

          {loadErrors.passkeys ? (
            <LoadError message={loadErrors.passkeys} onRetry={loadPasskeys} />
          ) : null}
          {passkeys === null ? (
            loadErrors.passkeys ? null : (
              <Skeleton className="h-16 w-full" />
            )
          ) : passkeys.length > 0 ? (
            <div className="border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead className="px-4">Name</TableHead>
                    <TableHead>Added</TableHead>
                    <TableHead>Last used</TableHead>
                    <TableHead className="w-12" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {passkeys.map((passkey) => (
                    <TableRow key={passkey.id}>
                      <TableCell className="px-4">
                        <span className="flex items-center gap-2">
                          <FingerprintIcon className="size-4 text-muted-foreground" />
                          <span className="truncate">{passkey.name}</span>
                          {passkey.synced ? (
                            <Badge variant="outline" className="font-normal">
                              Synced
                            </Badge>
                          ) : null}
                        </span>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {formatDate(passkey.createdAt)}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {formatDate(passkey.lastUsedAt)}
                      </TableCell>
                      <TableCell className="pr-2 text-right">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remove ${passkey.name}`}
                          disabled={busy !== null}
                          onClick={() =>
                            setConfirm({ kind: "remove-passkey", passkey })
                          }
                        >
                          {busy === `remove-passkey:${passkey.id}` ? (
                            <Spinner />
                          ) : (
                            <Trash2Icon />
                          )}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="border border-dashed px-4 py-3 text-xs text-muted-foreground">
              No passkeys yet.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-3 px-4 py-4">
          {loadErrors.linked ? (
            <LoadError message={loadErrors.linked} onRetry={loadLinked} />
          ) : null}
          <div className="flex items-center gap-2 text-sm font-medium">
            Social login
            {linked ? (
              <StatusBadge
                active={socialActive}
                activeLabel="Active"
                inactiveLabel="Inactive"
              />
            ) : (
              <Skeleton className="h-5 w-14" />
            )}
          </div>
          <div className="border">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40 hover:bg-muted/40">
                  <TableHead className="w-1/3 px-4">Provider</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Connected on</TableHead>
                  <TableHead className="w-28" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {PROVIDERS.map((provider) => {
                  const account = linked?.find(
                    (item) => item.provider === provider.id,
                  );
                  return (
                    <TableRow key={provider.id}>
                      <TableCell className="px-4">
                        <span className="flex items-center gap-2.5">
                          {provider.icon}
                          {provider.name}
                        </span>
                      </TableCell>
                      <TableCell>
                        {linked ? (
                          <ConnectionBadge connected={!!account} />
                        ) : (
                          <Skeleton className="h-5 w-24" />
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {formatDate(account?.connectedAt ?? null)}
                      </TableCell>
                      <TableCell className="pr-2 text-right">
                        {linked ? (
                          account ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={busy !== null}
                              onClick={() =>
                                setConfirm({
                                  kind: "unlink",
                                  provider: provider.id,
                                  name: provider.name,
                                })
                              }
                            >
                              {busy === `unlink:${provider.id}` ? (
                                <Spinner />
                              ) : (
                                <UnlinkIcon />
                              )}
                              Unlink
                            </Button>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={busy !== null}
                              onClick={() => void linkGoogle()}
                            >
                              {busy === `link:${provider.id}` ? (
                                <Spinner />
                              ) : (
                                <LinkIcon />
                              )}
                              Connect
                            </Button>
                          )
                        ) : null}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          {busy === "link:GOOGLE" ? <BrowserWaitHint /> : null}
        </div>
      </Section>

      <SessionsSection busy={busy} run={run} />

      <ActivitySection />

      <AuthenticatorDialog
        open={dialog === "authenticator"}
        onOpenChange={closeDialog}
        onEnabled={loadMfa}
      />
      <EmailMfaDialog
        open={dialog === "email"}
        email={me?.email}
        onOpenChange={closeDialog}
        onEnabled={loadMfa}
      />
      <ChangePasswordDialog
        open={dialog === "password"}
        onOpenChange={closeDialog}
      />
      <MfaProofDialog
        action={proof}
        status={mfa}
        email={me?.email}
        onOpenChange={(open) => {
          if (!open) setProof(null);
        }}
        onChanged={loadMfa}
      />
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
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.kind === "unlink"
                ? `Unlink ${confirm.name}?`
                : "Remove this passkey?"}
            </AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogBody>
            <AlertDialogDescription>
              {confirm?.kind === "unlink"
                ? `You won't be able to sign in with ${confirm.name} anymore. You can connect it again later.`
                : confirm?.kind === "remove-passkey"
                  ? `"${confirm.passkey.name}" won't be able to sign in to your account anymore.`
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
                if (current?.kind === "unlink") void unlink(current.provider);
                else if (current?.kind === "remove-passkey")
                  void removePasskey(current.passkey);
              }}
            >
              {confirm?.kind === "unlink" ? "Unlink" : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  );
}

function LoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <p className="text-xs text-destructive">{message}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

function Section({
  title,
  badge,
  children,
}: {
  title: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 text-sm font-medium">
        {title}
        {badge}
      </h2>
      <div className="divide-y border bg-card">{children}</div>
    </section>
  );
}

function Row({
  label,
  description,
  children,
}: {
  label: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-6 px-4 py-3.5">
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        {description ? (
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function StatusBadge({
  active,
  activeLabel,
  inactiveLabel,
}: {
  active: boolean;
  activeLabel: string;
  inactiveLabel: string;
}) {
  return active ? (
    <Badge
      variant="outline"
      className="border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
    >
      {activeLabel}
    </Badge>
  ) : (
    <Badge variant="secondary">{inactiveLabel}</Badge>
  );
}

function ConnectionBadge({ connected }: { connected: boolean }) {
  return (
    <Badge variant="outline" className="gap-1.5 font-normal">
      <span
        className={
          connected
            ? "size-1.5 rounded-full bg-emerald-500"
            : "size-1.5 rounded-full bg-muted-foreground"
        }
      />
      {connected ? "Connected" : "Not connected"}
    </Badge>
  );
}
