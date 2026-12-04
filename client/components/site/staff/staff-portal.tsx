"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { format, formatDistanceToNow } from "date-fns";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  KeyRoundIcon,
  LogOutIcon,
  MapPinIcon,
  PhoneIcon,
  UserRoundIcon,
} from "lucide-react";
import { roleLabel, typeLabel } from "@/components/app/business/business-parts";
import { PhoneInput } from "@/components/app/business/phone-input";
import { errorsFor, messageFor } from "@/components/auth/shared";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { isApiError } from "@/lib/api/errors";
import type {
  ActivityItem,
  AuditLogItem,
  CompanySummary,
  Me,
  MyMembership,
  PageMeta,
} from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { webApi } from "@/lib/web/api";
import { useWebSession, webSignOut } from "@/lib/web/session";
import { checkPasswordAndPin, PasswordInput, PinInput } from "./fields";

export function StaffPortal() {
  const session = useWebSession();
  const router = useRouter();

  useEffect(() => {
    if (session === "signedOut") router.replace("/staff/sign-in/");
  }, [session, router]);

  if (session !== "signedIn") {
    return (
      <section className="mx-auto w-full max-w-3xl px-4 py-12">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="mt-6 h-40 w-full" />
      </section>
    );
  }
  return <Portal />;
}

function Portal() {
  const params = useSearchParams();
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [companies, setCompanies] = useState<CompanySummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([webApi.me(), webApi.companies()])
      .then(([user, list]) => {
        if (!active) return;
        setMe(user);
        setCompanies(list);
      })
      .catch((err) => active && setError(messageFor(err)));
    return () => {
      active = false;
    };
  }, []);

  const requested = params.get("company");
  const selected =
    companies?.find((c) => c.id === requested) ?? companies?.[0] ?? null;

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-12">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          {me ? (
            <>
              <h1 className="text-2xl font-semibold tracking-tight">
                Hello, {me.name}
              </h1>
              <p className="text-sm text-muted-foreground">{me.email}</p>
            </>
          ) : (
            <Skeleton className="h-8 w-56" />
          )}
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            void webSignOut().then(() => router.replace("/staff/sign-in/"))
          }
        >
          <LogOutIcon />
          Sign out
        </Button>
      </div>

      {error ? <FieldError>{error}</FieldError> : null}

      {companies && companies.length === 0 ? (
        <p className="border p-6 text-sm text-muted-foreground">
          You&apos;re not part of any business yet. Open the invitation email a
          business sent you to join it.
        </p>
      ) : null}

      {companies && companies.length > 1 ? (
        <nav aria-label="Businesses" className="flex flex-wrap gap-2">
          {companies.map((company) => (
            <Button
              key={company.id}
              size="sm"
              variant={company.id === selected?.id ? "default" : "outline"}
              onClick={() =>
                router.replace(
                  `/staff/?company=${encodeURIComponent(company.id)}`,
                )
              }
            >
              {company.name}
            </Button>
          ))}
        </nav>
      ) : null}

      {selected ? <BusinessPanel key={selected.id} company={selected} /> : null}
    </section>
  );
}

function BusinessPanel({ company }: { company: CompanySummary }) {
  const [membership, setMembership] = useState<MyMembership | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    webApi
      .membership(company.id)
      .then((m) => active && setMembership(m))
      .catch((err) => active && setError(messageFor(err)));
    return () => {
      active = false;
    };
  }, [company.id]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">{company.name}</h2>
        <p className="text-sm text-muted-foreground">
          {typeLabel(company.businessType)}
          {company.status === "SUSPENDED" ? " · Suspended" : null}
        </p>
      </div>

      {error ? <FieldError>{error}</FieldError> : null}
      {!membership && !error ? <Skeleton className="h-32 w-full" /> : null}
      {membership ? (
        <>
          <MembershipCard
            companyId={company.id}
            membership={membership}
            onChange={setMembership}
          />
          <PinCard
            companyId={company.id}
            membership={membership}
            onChange={setMembership}
          />
        </>
      ) : null}

      <Tabs defaultValue="work">
        <TabsList variant="line">
          <TabsTrigger value="work">My activity</TabsTrigger>
          <TabsTrigger value="sign-ins">Sign-ins</TabsTrigger>
        </TabsList>
        <TabsContent value="work" className="pt-4">
          <MyWork companyId={company.id} />
        </TabsContent>
        <TabsContent value="sign-ins" className="pt-4">
          <SignIns />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function MembershipCard({
  companyId,
  membership,
  onChange,
}: {
  companyId: string;
  membership: MyMembership;
  onChange: (m: MyMembership) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [phone, setPhone] = useState(membership.phone ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const places = membership.allEstablishments
    ? "All locations"
    : membership.establishments.map((e) => e.name).join(", ") ||
      "No location yet. Ask your manager.";

  async function save() {
    setPending(true);
    setError(null);
    try {
      onChange(await webApi.updateMembership(companyId, { phone }));
      setEditing(false);
    } catch (err) {
      setError(errorsFor(err, ["phone"] as const).phone ?? messageFor(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 border p-4 text-sm">
      <div className="flex items-center gap-2">
        <UserRoundIcon className="size-4 text-muted-foreground" />
        <span className="text-muted-foreground">Role</span>
        <span className="font-medium">{roleLabel(membership.role)}</span>
      </div>
      <div className="flex items-center gap-2">
        <MapPinIcon className="size-4 text-muted-foreground" />
        <span className="text-muted-foreground">Where</span>
        <span>{places}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <PhoneIcon className="size-4 text-muted-foreground" />
        <span className="text-muted-foreground">Work phone</span>
        {editing ? (
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <PhoneInput
              value={phone}
              onChange={setPhone}
              disabled={pending}
              invalid={!!error}
            />
            <div className="flex gap-2">
              <Button size="sm" onClick={() => void save()} disabled={pending}>
                {pending ? <Spinner /> : null}
                Save
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setEditing(false);
                  setPhone(membership.phone ?? "");
                  setError(null);
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <>
            <span>{membership.phone ?? "Not set"}</span>
            <Button
              size="sm"
              variant="link"
              className="h-auto px-0"
              onClick={() => setEditing(true)}
            >
              Change
            </Button>
          </>
        )}
      </div>
      {error ? <FieldError>{error}</FieldError> : null}
      {membership.joinedAt ? (
        <p className="text-xs text-muted-foreground">
          Joined on {format(new Date(membership.joinedAt), "d MMM yyyy")}
        </p>
      ) : null}
    </div>
  );
}

function PinCard({
  companyId,
  membership,
  onChange,
}: {
  companyId: string;
  membership: MyMembership;
  onChange: (m: MyMembership) => void;
}) {
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("currentPassword") ?? "");
    const values = {
      pin: String(form.get("pin") ?? ""),
      confirmPin: String(form.get("confirmPin") ?? ""),
    };
    const next: Record<string, string> = checkPasswordAndPin(values);
    if (!password) next.currentPassword = "Enter your password.";
    setErrors(next);
    if (Object.keys(next).length) return;

    setPending(true);
    try {
      await webApi.confirmPassword(password);
    } catch (err) {
      setErrors(
        isApiError(err, "INVALID_PASSWORD")
          ? { currentPassword: "That password isn't right." }
          : { form: messageFor(err) },
      );
      setPending(false);
      return;
    }
    try {
      onChange(await webApi.setPin(companyId, values.pin));
      setOpen(false);
      setDone(true);
    } catch (err) {
      setErrors(errorsFor(err, ["pin"] as const));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 border p-4 text-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <KeyRoundIcon className="size-4 text-muted-foreground" />
          <span className="text-muted-foreground">PIN</span>
          <span>
            {membership.hasPin
              ? membership.pinUpdatedAt
                ? `Set ${formatDistanceToNow(new Date(membership.pinUpdatedAt), { addSuffix: true })}`
                : "Set"
              : "Not set"}
          </span>
          {done ? <span className="text-muted-foreground">· Saved</span> : null}
        </div>
        {!open ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setOpen(true);
              setDone(false);
            }}
          >
            {membership.hasPin ? "Change PIN" : "Set PIN"}
          </Button>
        ) : null}
      </div>
      {open ? (
        <form noValidate onSubmit={onSubmit}>
          <FieldGroup>
            <Field data-invalid={!!errors.currentPassword}>
              <FieldLabel htmlFor="currentPassword">Your password</FieldLabel>
              <PasswordInput
                id="currentPassword"
                name="currentPassword"
                autoComplete="current-password"
                autoFocus
                disabled={pending}
                aria-invalid={!!errors.currentPassword}
              />
              <FieldError>{errors.currentPassword}</FieldError>
            </Field>
            <Field data-invalid={!!errors.pin}>
              <FieldLabel htmlFor="pin">New PIN</FieldLabel>
              <PinInput
                id="pin"
                name="pin"
                disabled={pending}
                aria-invalid={!!errors.pin}
              />
              <FieldDescription>4 to 6 digits.</FieldDescription>
              <FieldError>{errors.pin}</FieldError>
            </Field>
            <Field data-invalid={!!errors.confirmPin}>
              <FieldLabel htmlFor="confirmPin">Confirm new PIN</FieldLabel>
              <PinInput
                id="confirmPin"
                name="confirmPin"
                disabled={pending}
                aria-invalid={!!errors.confirmPin}
              />
              <FieldError>{errors.confirmPin}</FieldError>
            </Field>
            {errors.form ? <FieldError>{errors.form}</FieldError> : null}
            <div className="flex gap-2">
              <Button type="submit" disabled={pending}>
                {pending ? <Spinner /> : null}
                Save PIN
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setOpen(false);
                  setErrors({});
                }}
              >
                Cancel
              </Button>
            </div>
          </FieldGroup>
        </form>
      ) : null}
    </div>
  );
}

function describeWork(item: AuditLogItem): string {
  switch (item.action) {
    case "member.joined":
      return "Joined the business";
    case "member.pin_changed":
      return "Changed your PIN";
    case "member.updated":
      return item.changes?.phone
        ? "Changed your work phone"
        : "Updated a team member";
    case "member.invited":
      return "Invited someone to the team";
    case "member.removed":
      return "Removed someone from the team";
    case "company.created":
      return "Created the business";
    case "company.updated":
      return "Updated the business details";
    case "establishment.created":
      return "Added a location";
    case "establishment.updated":
      return "Updated a location";
    default:
      return item.action.replaceAll(".", " ").replaceAll("_", " ");
  }
}

const SIGN_IN_EVENTS: Record<string, string> = {
  authn_login_success: "Signed in",
  authn_login_successafterfail: "Signed in after failed attempts",
  authn_login_fail: "Failed sign-in",
  session_logout: "Signed out",
  session_new_device: "Signed in on a new device",
  session_revoked: "Signed out a device",
  authn_password_change: "Changed password",
  authn_password_reset: "Reset password",
  authn_password_reset_request: "Asked to reset password",
  company_member_joined: "Joined a business",
  company_member_removed: "Removed from a business",
  authz_change: "Role changed",
  user_email_verified: "Email confirmed",
  reauth_success: "Confirmed it's you",
  reauth_fail: "Failed to confirm it's you",
};

function Paged<T extends { id: string; occurredAt: string }>({
  load,
  render,
  empty,
}: {
  load: (page: number) => Promise<{ data: T[]; meta?: PageMeta }>;
  render: (item: T) => {
    title: string;
    detail?: string | null;
    alert?: boolean;
  };
  empty: string;
}) {
  const [page, setPage] = useState(1);
  const [state, setState] = useState<{
    page: number;
    items: T[];
    meta?: PageMeta;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    load(page)
      .then((res) => {
        if (!active) return;
        setError(null);
        setState({ page, items: res.data, meta: res.meta });
      })
      .catch((err) => active && setError(messageFor(err)));
    return () => {
      active = false;
    };
  }, [load, page]);

  if (error) return <FieldError>{error}</FieldError>;
  if (!state) return <Skeleton className="h-40 w-full" />;
  if (!state.items.length) {
    return <p className="text-sm text-muted-foreground">{empty}</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="divide-y border">
        {state.items.map((item) => {
          const { title, detail, alert } = render(item);
          return (
            <li
              key={item.id}
              className="flex flex-col gap-0.5 px-4 py-3 text-sm"
            >
              <div className="flex items-center justify-between gap-4">
                <span className={cn(alert && "text-destructive")}>{title}</span>
                <time
                  dateTime={item.occurredAt}
                  title={format(new Date(item.occurredAt), "d MMM yyyy, HH:mm")}
                  className="shrink-0 text-xs text-muted-foreground"
                >
                  {formatDistanceToNow(new Date(item.occurredAt), {
                    addSuffix: true,
                  })}
                </time>
              </div>
              {detail ? (
                <span className="text-xs text-muted-foreground">{detail}</span>
              ) : null}
            </li>
          );
        })}
      </ul>
      {state.meta && state.meta.totalPages > 1 ? (
        <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
          <span>
            Page {state.meta.page} of {state.meta.totalPages}
          </span>
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="Previous page"
            disabled={!state.meta.hasPrev}
            onClick={() => setPage((p) => p - 1)}
          >
            <ChevronLeftIcon />
          </Button>
          <Button
            size="icon-sm"
            variant="outline"
            aria-label="Next page"
            disabled={!state.meta.hasNext}
            onClick={() => setPage((p) => p + 1)}
          >
            <ChevronRightIcon />
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function MyWork({ companyId }: { companyId: string }) {
  const load = useCallback(
    (page: number) => webApi.myActivity(companyId, page),
    [companyId],
  );
  return (
    <Paged<AuditLogItem>
      load={load}
      empty="Nothing yet. Your sales, tills and other work will show here."
      render={(item) => ({ title: describeWork(item), detail: item.ipAddress })}
    />
  );
}

function SignIns() {
  const load = useCallback((page: number) => webApi.signInActivity(page), []);
  return (
    <Paged<ActivityItem>
      load={load}
      empty="No sign-ins yet."
      render={(item) => ({
        title:
          SIGN_IN_EVENTS[item.event] ??
          item.event
            .replaceAll("_", " ")
            .replace(/^\w/, (c) => c.toUpperCase()),
        detail:
          [item.deviceName, item.location, item.current ? "This device" : null]
            .filter(Boolean)
            .join(" · ") || null,
        alert: item.outcome === "FAILURE" || item.level === "CRITICAL",
      })}
    />
  );
}
