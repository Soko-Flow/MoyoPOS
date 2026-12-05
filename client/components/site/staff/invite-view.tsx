"use client";

import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { format } from "date-fns";
import {
  ArrowLeftIcon,
  CheckIcon,
  InfoIcon,
  MailIcon,
  MapPinIcon,
  ShieldCheckIcon,
  XIcon,
} from "lucide-react";
import {
  ROLE_DESCRIPTIONS,
  roleLabel,
  typeLabel,
} from "@/components/app/business/business-parts";
import { PhoneInput } from "@/components/app/business/phone-input";
import { AuthShowcase } from "@/components/auth/auth-showcase";
import {
  ENTER,
  errorsFor,
  messageFor,
  PASSWORD_MAX,
  PASSWORD_MIN,
} from "@/components/auth/shared";
import { Logo } from "@/components/global/logo";
import { Turnstile } from "@/components/site/turnstile";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import type { InvitationLookup } from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { webApi } from "@/lib/web/api";
import { PasswordInput } from "./fields";

type Load =
  | { status: "loading" }
  | { status: "invalid"; message: string }
  | { status: "ready"; token: string; invitation: InvitationLookup };

type Screen = "review" | "account" | "existing" | "accepted" | "declined";

type Errors = Record<string, string | undefined>;

const NAME_MAX = 100;

export function InviteView() {
  const [load, setLoad] = useState<Load>({ status: "loading" });

  useEffect(() => {
    let active = true;
    const token = window.location.hash.slice(1);
    const incomplete = !/^[A-Za-z0-9_-]{43}$/.test(token);
    const lookup = incomplete
      ? Promise.reject(new Error("incomplete"))
      : webApi.lookupInvitation(token);
    lookup
      .then((invitation) => {
        if (active) setLoad({ status: "ready", token, invitation });
      })
      .catch((error) => {
        if (!active) return;
        setLoad({
          status: "invalid",
          message: incomplete
            ? "This link is incomplete. Open the invitation from your email again."
            : messageFor(error),
        });
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <InviteShell>
      {load.status === "loading" ? (
        <div className="flex flex-col gap-6">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : load.status === "invalid" ? (
        <Result
          key="invalid"
          icon={<XIcon className="size-5" />}
          title="Invitation not available"
          description={load.message}
        />
      ) : (
        <InvitationFlow token={load.token} invitation={load.invitation} />
      )}
    </InviteShell>
  );
}

function InvitationFlow({
  token,
  invitation,
}: {
  token: string;
  invitation: InvitationLookup;
}) {
  const [screen, setScreen] = useState<Screen>("review");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  const [human, setHuman] = useState<string | null>(null);
  const [check, setCheck] = useState(0);
  const company = invitation.company.name;

  function goTo(next: Screen) {
    setErrors({});
    setScreen(next);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Errors = {};
    const trimmed = name.trim();
    if (!trimmed) next.name = "Enter your name.";
    else if (trimmed.length > NAME_MAX)
      next.name = `Use at most ${NAME_MAX} characters.`;
    if (password.length < PASSWORD_MIN)
      next.password = `Use at least ${PASSWORD_MIN} characters.`;
    else if (password.length > PASSWORD_MAX)
      next.password = `Use no more than ${PASSWORD_MAX} characters.`;
    setErrors(next);
    if (next.name || next.password) return;

    setPending(true);
    try {
      await webApi.acceptInvitation(
        token,
        { name: trimmed, password, ...(phone && { phone }) },
        human,
      );
      setPassword("");
      goTo("accepted");
    } catch (error) {
      setErrors(errorsFor(error, ["name", "phone", "password"] as const));
      setHuman(null);
      setCheck((n) => n + 1);
    } finally {
      setPending(false);
    }
  }

  if (screen === "review") {
    return (
      <Review
        token={token}
        invitation={invitation}
        onAccept={() =>
          goTo(invitation.account === "NEW" ? "account" : "existing")
        }
        onDeclined={() => goTo("declined")}
      />
    );
  }

  if (screen === "accepted") {
    return (
      <Result
        key="accepted"
        icon={<CheckIcon className="size-5" />}
        solid
        title="You're in"
        description={
          <>
            You&apos;re now part of{" "}
            <span className="text-foreground">{company}</span>. Sign in with{" "}
            <span className="text-foreground">{invitation.email}</span> and your
            password to start working.
          </>
        }
      />
    );
  }

  if (screen === "declined") {
    return (
      <Result
        key="declined"
        icon={<XIcon className="size-5" />}
        title="Invitation declined"
        description={`You won't join ${company}. You can close this page.`}
      />
    );
  }

  if (screen === "existing") {
    return (
      <div className={`flex flex-col items-center gap-5 ${ENTER}`}>
        <Result
          key="existing"
          icon={<InfoIcon className="size-5" />}
          title="You already have an account"
          description={
            <>
              <span className="text-foreground">{invitation.email}</span>{" "}
              already has a Moyo account. Accepting with an existing account
              isn&apos;t available on the website yet.
            </>
          }
        />
        <BackButton onClick={() => goTo("review")} />
      </div>
    );
  }

  const passwordOk =
    password.length >= PASSWORD_MIN && password.length <= PASSWORD_MAX;

  return (
    <div key="account" className={`flex flex-col gap-6 ${ENTER}`}>
      <Heading
        title="Create your account"
        description={`You'll use it to sign in and work with ${company}.`}
      />
      <form noValidate onSubmit={onSubmit}>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input
              id="email"
              value={invitation.email}
              readOnly
              autoComplete="username"
              className="bg-muted/50 text-muted-foreground"
            />
          </Field>
          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor="name">Full name</FieldLabel>
            <Input
              id="name"
              autoComplete="name"
              autoFocus
              maxLength={NAME_MAX}
              value={name}
              onChange={(event) => setName(event.target.value)}
              aria-invalid={!!errors.name}
              disabled={pending}
            />
            <FieldError>{errors.name}</FieldError>
          </Field>
          <Field data-invalid={!!errors.phone}>
            <FieldLabel htmlFor="phone">
              Phone{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </FieldLabel>
            <PhoneInput
              id="phone"
              value={phone}
              onChange={setPhone}
              disabled={pending}
              invalid={!!errors.phone}
            />
            <FieldError>{errors.phone}</FieldError>
          </Field>
          <Field data-invalid={!!errors.password}>
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <PasswordInput
              id="password"
              autoComplete="new-password"
              maxLength={PASSWORD_MAX}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={!!errors.password}
              aria-describedby="password-hint"
              disabled={pending}
            />
            {errors.password ? (
              <FieldError>{errors.password}</FieldError>
            ) : (
              <FieldDescription
                id="password-hint"
                className={cn(
                  "flex items-center gap-1.5",
                  passwordOk && "text-foreground",
                )}
              >
                {passwordOk ? <CheckIcon className="size-3.5" /> : null}
                {passwordOk
                  ? "Long enough"
                  : `At least ${PASSWORD_MIN} characters (${password.length}/${PASSWORD_MIN}). A short sentence works well.`}
              </FieldDescription>
            )}
          </Field>
          <Turnstile
            key={check}
            action="accept-invitation"
            onToken={setHuman}
          />
          {errors.form ? <FieldError>{errors.form}</FieldError> : null}
          <Button type="submit" size="lg" className="w-full" disabled={pending}>
            {pending ? <Spinner /> : null}
            Create account and join
          </Button>
          <BackButton onClick={() => goTo("review")} disabled={pending} />
        </FieldGroup>
      </form>
    </div>
  );
}

/* Same two columns as the desktop (auth) screens. */
function InviteShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex flex-1 items-center justify-center p-6 lg:p-10">
      <div className="grid w-full max-w-6xl items-stretch gap-10 md:grid-cols-[1.1fr_1fr] lg:gap-16">
        <AuthShowcase className="hidden min-h-136 md:flex" />
        <div className="flex items-center justify-center">
          <div className="w-full max-w-sm">
            <Logo size={40} priority className="mb-8 md:hidden" />
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

function Heading({
  title,
  description,
}: {
  title: string;
  description?: ReactNode;
}) {
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {description ? (
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      ) : null}
    </div>
  );
}

function BackButton({
  onClick,
  disabled,
}: {
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="self-center"
      onClick={onClick}
      disabled={disabled}
    >
      <ArrowLeftIcon />
      Back
    </Button>
  );
}

function Review({
  token,
  invitation,
  onAccept,
  onDeclined,
}: {
  token: string;
  invitation: InvitationLookup;
  onAccept: () => void;
  onDeclined: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { company, role } = invitation;
  const places = invitation.allEstablishments
    ? "All locations"
    : invitation.establishments.join(", ") || "No location yet";

  async function decline() {
    setPending(true);
    setError(null);
    try {
      await webApi.declineInvitation(token);
      onDeclined();
    } catch (err) {
      setError(messageFor(err));
      setPending(false);
    }
  }

  return (
    <div key="review" className={`flex flex-col gap-6 ${ENTER}`}>
      <Heading
        title={`Join ${company.name}`}
        description={`${invitation.invitedBy ?? "Someone"} invited you to work with them on Moyo.`}
      />

      <div className="border bg-background">
        <div className="border-b p-4">
          <p className="font-medium">{company.name}</p>
          <p className="text-xs text-muted-foreground">
            {typeLabel(company.businessType)} · {company.city}
          </p>
        </div>
        <ul className="flex flex-col gap-3 p-4 text-sm">
          <li className="flex gap-3">
            <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <div>
              <p>{roleLabel(role)}</p>
              <p className="text-xs text-muted-foreground">
                {ROLE_DESCRIPTIONS[role]}
              </p>
            </div>
          </li>
          <li className="flex gap-3">
            <MapPinIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <p>{places}</p>
          </li>
          <li className="flex gap-3">
            <MailIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <p className="break-all">{invitation.email}</p>
          </li>
        </ul>
      </div>

      {confirming ? (
        <div key="confirm" className={`flex flex-col gap-3 ${ENTER}`}>
          <p className="text-sm text-muted-foreground">
            Decline this invitation? You&apos;ll need a new one to join{" "}
            {company.name} later.
          </p>
          <Button
            variant="destructive"
            size="lg"
            className="w-full"
            onClick={() => void decline()}
            disabled={pending}
          >
            {pending ? <Spinner /> : null}
            Yes, decline
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="self-center"
            onClick={() => {
              setError(null);
              setConfirming(false);
            }}
            disabled={pending}
          >
            Keep the invitation
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <Button size="lg" className="w-full" onClick={onAccept}>
            Accept invitation
          </Button>
          <Button
            variant="outline"
            size="lg"
            className="w-full"
            onClick={() => setConfirming(true)}
          >
            Decline
          </Button>
        </div>
      )}

      {error ? <FieldError>{error}</FieldError> : null}

      <p className="text-center text-xs text-balance text-muted-foreground">
        This invitation expires on{" "}
        {format(new Date(invitation.expiresAt), "d MMM yyyy 'at' HH:mm")}.
      </p>
    </div>
  );
}

function Result({
  icon,
  solid,
  title,
  description,
}: {
  icon: ReactNode;
  solid?: boolean;
  title: string;
  description: ReactNode;
}) {
  return (
    <div className={`flex flex-col items-center gap-5 text-center ${ENTER}`}>
      <div
        className={
          solid
            ? "flex size-12 items-center justify-center border bg-foreground text-background"
            : "flex size-12 items-center justify-center border text-muted-foreground"
        }
      >
        {icon}
      </div>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}
