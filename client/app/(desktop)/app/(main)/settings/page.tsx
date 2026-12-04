"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import { InfoIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { businessHref } from "@/components/app/business/business-parts";
import { useMe, useSetMe } from "@/components/app/me";
import {
  needsReauth,
  ReauthForm,
  reauthMethodsFrom,
} from "@/components/app/security/reauth-form";
import { errorsFor, messageFor } from "@/components/auth/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { authApi, isApiError } from "@/lib/api";
import type { ReauthMethod } from "@/lib/api";

const NAME_MAX = 100;

export default function SettingsPage() {
  const me = useMe();
  const { theme, setTheme } = useTheme();

  const memberSince = me
    ? new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(
        new Date(me.createdAt),
      )
    : null;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-6 py-10">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">General</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {me
            ? `${me.email} · Member since ${memberSince}`
            : "Loading your account…"}
        </p>
      </div>

      <Section title="Preferences">
        <Row label="Display name">
          <DisplayNameButton currentName={me?.name} />
        </Row>

        <Row
          label={
            <span className="flex items-center gap-2">
              Email
              {me?.emailVerifiedAt ? (
                <Badge variant="outline" className="gap-1.5">
                  <span className="size-1.5 rounded-full bg-emerald-500" />
                  Verified
                </Badge>
              ) : null}
            </span>
          }
        >
          <span className="inline-flex h-8 max-w-64 items-center truncate border px-3 text-xs">
            {me?.email ?? "…"}
          </span>
        </Row>

        <Row label="Appearance">
          <NativeSelect
            value={theme ?? "system"}
            onChange={(event) => setTheme(event.target.value)}
            aria-label="Appearance"
          >
            <NativeSelectOption value="light">Light</NativeSelectOption>
            <NativeSelectOption value="dark">Dark</NativeSelectOption>
            <NativeSelectOption value="system">System</NativeSelectOption>
          </NativeSelect>
        </Row>
      </Section>

      <Section title="Delete your profile">
        <DeleteProfileRow email={me?.email} />
      </Section>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-medium">{title}</h2>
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

function DisplayNameButton({ currentName }: { currentName?: string }) {
  const setMe = useSetMe();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  function start() {
    setName(currentName ?? "");
    setError(undefined);
    setOpen(true);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const value = name.trim();
    if (!value) return setError("Enter your name.");
    if (value.length > NAME_MAX)
      return setError(`Use at most ${NAME_MAX} characters.`);
    if (value === currentName) return setOpen(false);

    setPending(true);
    setError(undefined);
    try {
      setMe(await authApi.updateMe({ name: value }));
      setOpen(false);
    } catch (err) {
      const errors = errorsFor(err, ["name"] as const);
      setError(errors.name ?? errors.form);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button variant="outline" onClick={start}>
        <span className="max-w-48 truncate">
          {currentName || "Set display name"}
        </span>
        <PencilIcon />
      </Button>

      <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
        <DialogContent>
          <form
            noValidate
            onSubmit={onSubmit}
            className="flex min-h-0 flex-col"
          >
            <DialogHeader>
              <DialogTitle>Display name</DialogTitle>
              <DialogDescription>
                Shown on your account, receipts and in your team.
              </DialogDescription>
            </DialogHeader>
            <DialogBody>
              <Field data-invalid={!!error}>
                <FieldLabel htmlFor="display-name">Name</FieldLabel>
                <Input
                  id="display-name"
                  autoFocus
                  autoComplete="name"
                  maxLength={NAME_MAX}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  aria-invalid={!!error}
                  disabled={pending}
                />
                <FieldError>{error}</FieldError>
              </Field>
            </DialogBody>
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setOpen(false)}
                disabled={pending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? <Spinner /> : null}
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

function DeleteProfileRow({ email }: { email?: string }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reauth, setReauth] = useState<ReauthMethod[] | null>(null);
  // Businesses this user is the only owner of: they block the deletion.
  const [owned, setOwned] = useState<{ id: string; name: string }[]>([]);

  function start() {
    setConfirm("");
    setError(null);
    setReauth(null);
    setOwned([]);
    setOpen(true);
  }

  async function remove() {
    setPending(true);
    setError(null);
    setOwned([]);
    try {
      await authApi.deleteAccount();
    } catch (err) {
      if (needsReauth(err)) setReauth(reauthMethodsFrom(err));
      else {
        setError(messageFor(err));
        if (isApiError(err, "COMPANY_OWNER")) {
          const details = err.details as
            { companies?: { id: string; name: string }[] } | undefined;
          setOwned(details?.companies ?? []);
        }
      }
      setPending(false);
    }
  }

  return (
    <>
      <Row
        label={
          <span className="flex items-center gap-1.5">
            Delete your profile
            <InfoIcon
              className="size-3.5 text-muted-foreground"
              aria-label="Deleting is permanent and can't be undone"
            />
          </span>
        }
        description={`Permanently delete the user ${email ?? ""}`.trim()}
      >
        <Button variant="destructive" onClick={start}>
          <Trash2Icon />
          Delete user
        </Button>
      </Row>

      <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
        <DialogContent showCloseButton={!pending}>
          {reauth ? (
            <ReauthForm
              methods={reauth}
              onCancel={() => setOpen(false)}
              onDone={() => {
                setReauth(null);
                void remove();
              }}
            />
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Delete your profile?</DialogTitle>
                <DialogDescription>
                  This permanently deletes {email ?? "your account"} with its
                  sessions, passkeys and two-factor settings. It can&apos;t be
                  undone.
                </DialogDescription>
              </DialogHeader>
              <DialogBody>
                <Field data-invalid={!!error}>
                  <FieldLabel htmlFor="confirm-delete">
                    Type{" "}
                    <span className="font-mono text-foreground">DELETE</span>{" "}
                    to confirm
                  </FieldLabel>
                  <Input
                    id="confirm-delete"
                    autoComplete="off"
                    autoFocus
                    value={confirm}
                    onChange={(event) => setConfirm(event.target.value)}
                    disabled={pending}
                  />
                  {error ? <FieldError>{error}</FieldError> : null}
                  {owned.length ? (
                    <ul className="flex flex-col gap-1 border bg-muted/40 px-3 py-2 text-xs">
                      {owned.map((company) => (
                        <li key={company.id}>
                          <Link
                            href={businessHref(company.id)}
                            className="underline-offset-4 hover:underline"
                          >
                            {company.name}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </Field>
              </DialogBody>
              <DialogFooter>
                <Button
                  variant="ghost"
                  onClick={() => setOpen(false)}
                  disabled={pending}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  disabled={confirm !== "DELETE" || pending}
                  onClick={() => void remove()}
                >
                  {pending ? <Spinner /> : <Trash2Icon />}
                  Delete user
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
