"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { MailIcon, MapPinIcon, UserRoundIcon } from "lucide-react";
import { roleLabel, typeLabel } from "@/components/app/business/business-parts";
import { PhoneInput } from "@/components/app/business/phone-input";
import { errorsFor, messageFor } from "@/components/auth/shared";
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
import { isApiError } from "@/lib/api/errors";
import type { InvitationLookup } from "@/lib/api/types";
import { webApi } from "@/lib/web/api";
import { useWebSession, webSignIn, webSignOut } from "@/lib/web/session";
import {
  checkPasswordAndPin,
  PasswordInput,
  PinInput,
  StaffShell,
} from "./fields";
import { SignInForm } from "./sign-in-form";

type Load =
  | { status: "loading" }
  | { status: "invalid"; message: string }
  | { status: "ready"; token: string; invitation: InvitationLookup };

const staffHome = (companyId: string) =>
  `/staff/?company=${encodeURIComponent(companyId)}`;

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

  if (load.status === "loading") {
    return (
      <StaffShell title="Your invitation">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-64 w-full" />
      </StaffShell>
    );
  }

  if (load.status === "invalid") {
    return (
      <StaffShell title="Invitation not available">
        <p className="text-sm text-muted-foreground">{load.message}</p>
      </StaffShell>
    );
  }

  const { invitation, token } = load;
  return (
    <StaffShell
      title={`Join ${invitation.company.name}`}
      description={
        invitation.account === "NEW"
          ? "Create your Moyo account to accept. You'll use your PIN on the business's computers."
          : "You already have a Moyo account. Sign in, then choose the PIN you'll use on this business's computers."
      }
    >
      <InvitationSummary invitation={invitation} />
      {invitation.account === "NEW" ? (
        <NewAccountForm token={token} invitation={invitation} />
      ) : (
        <ExistingAccount token={token} invitation={invitation} />
      )}
    </StaffShell>
  );
}

function InvitationSummary({ invitation }: { invitation: InvitationLookup }) {
  const places = invitation.allEstablishments
    ? "All locations"
    : invitation.establishments.join(", ") || "No location yet";
  return (
    <div className="flex flex-col gap-3 border p-4 text-sm">
      <p>
        {invitation.invitedBy ?? "Someone"} invited you to join{" "}
        <span className="font-medium">{invitation.company.name}</span> (
        {typeLabel(invitation.company.businessType)}, {invitation.company.city}
        ).
      </p>
      <ul className="flex flex-col gap-1.5 text-muted-foreground">
        <li className="flex items-center gap-2">
          <UserRoundIcon className="size-4" />
          Role:{" "}
          <span className="text-foreground">{roleLabel(invitation.role)}</span>
        </li>
        <li className="flex items-center gap-2">
          <MapPinIcon className="size-4" />
          {places}
        </li>
        <li className="flex items-center gap-2">
          <MailIcon className="size-4" />
          {invitation.email}
        </li>
      </ul>
      <p className="text-xs text-muted-foreground">
        Expires on {format(new Date(invitation.expiresAt), "d MMM yyyy, HH:mm")}
      </p>
    </div>
  );
}

function PinFields({
  errors,
  disabled,
}: {
  errors: Record<string, string | undefined>;
  disabled: boolean;
}) {
  return (
    <>
      <Field data-invalid={!!errors.pin}>
        <FieldLabel htmlFor="pin">PIN</FieldLabel>
        <PinInput
          id="pin"
          name="pin"
          disabled={disabled}
          aria-invalid={!!errors.pin}
        />
        <FieldDescription>
          4 to 6 digits. You type it on this business&apos;s computers to start
          working. Don&apos;t share it.
        </FieldDescription>
        <FieldError>{errors.pin}</FieldError>
      </Field>
      <Field data-invalid={!!errors.confirmPin}>
        <FieldLabel htmlFor="confirmPin">Confirm PIN</FieldLabel>
        <PinInput
          id="confirmPin"
          name="confirmPin"
          disabled={disabled}
          aria-invalid={!!errors.confirmPin}
        />
        <FieldError>{errors.confirmPin}</FieldError>
      </Field>
    </>
  );
}

function NewAccountForm({
  token,
  invitation,
}: {
  token: string;
  invitation: InvitationLookup;
}) {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [pending, setPending] = useState(false);
  const [human, setHuman] = useState<string | null>(null);
  const [check, setCheck] = useState(0);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values = {
      name: String(form.get("name") ?? "").trim(),
      password: String(form.get("password") ?? ""),
      confirmPassword: String(form.get("confirmPassword") ?? ""),
      pin: String(form.get("pin") ?? ""),
      confirmPin: String(form.get("confirmPin") ?? ""),
    };
    const next: Record<string, string> = checkPasswordAndPin(values);
    if (!values.name) next.name = "Enter your name.";
    setErrors(next);
    if (Object.keys(next).length) return;

    setPending(true);
    try {
      const accepted = await webApi.acceptInvitation(
        token,
        {
          name: values.name,
          password: values.password,
          pin: values.pin,
          ...(phone && { phone }),
        },
        human,
      );
      const signedIn = await webSignIn(accepted.email, values.password).catch(
        () => null,
      );
      router.replace(
        signedIn?.status === "signedIn"
          ? staffHome(accepted.company.id)
          : "/staff/sign-in/",
      );
    } catch (error) {
      setErrors(
        errorsFor(error, ["name", "phone", "password", "pin"] as const),
      );
      setHuman(null);
      setCheck((n) => n + 1);
      setPending(false);
    }
  }

  return (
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
            name="name"
            autoComplete="name"
            maxLength={100}
            autoFocus
            disabled={pending}
            aria-invalid={!!errors.name}
          />
          <FieldError>{errors.name}</FieldError>
        </Field>
        <Field data-invalid={!!errors.phone}>
          <FieldLabel htmlFor="phone">Phone (optional)</FieldLabel>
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
            name="password"
            autoComplete="new-password"
            disabled={pending}
            aria-invalid={!!errors.password}
          />
          <FieldDescription>
            At least 15 characters. You use it to sign in on this website.
          </FieldDescription>
          <FieldError>{errors.password}</FieldError>
        </Field>
        <Field data-invalid={!!errors.confirmPassword}>
          <FieldLabel htmlFor="confirmPassword">Confirm password</FieldLabel>
          <PasswordInput
            id="confirmPassword"
            name="confirmPassword"
            autoComplete="new-password"
            disabled={pending}
            aria-invalid={!!errors.confirmPassword}
          />
          <FieldError>{errors.confirmPassword}</FieldError>
        </Field>
        <PinFields errors={errors} disabled={pending} />
        <Turnstile key={check} action="accept-invitation" onToken={setHuman} />
        {errors.form ? <FieldError>{errors.form}</FieldError> : null}
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <Spinner /> : null}
          Accept and create my account
        </Button>
      </FieldGroup>
    </form>
  );
}

function ExistingAccount({
  token,
  invitation,
}: {
  token: string;
  invitation: InvitationLookup;
}) {
  const session = useWebSession();
  const [email, setEmail] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (session !== "signedIn") return;
    let active = true;
    webApi
      .me()
      .then((me) => active && setEmail(me.email))
      .catch((error) => active && setLoadError(messageFor(error)));
    return () => {
      active = false;
    };
  }, [session]);

  if (
    session === "loading" ||
    (session === "signedIn" && !email && !loadError)
  ) {
    return <Skeleton className="h-48 w-full" />;
  }
  if (session === "signedOut") {
    return (
      <SignInForm fixedEmail={invitation.email} onSignedIn={() => undefined} />
    );
  }
  if (loadError) return <FieldError>{loadError}</FieldError>;

  if (email !== invitation.email) {
    return (
      <div className="flex flex-col gap-3 text-sm">
        <p>
          You&apos;re signed in as <span className="font-medium">{email}</span>,
          but this invitation is for{" "}
          <span className="font-medium">{invitation.email}</span>.
        </p>
        <Button variant="outline" onClick={() => void webSignOut()}>
          Sign out and use {invitation.email}
        </Button>
      </div>
    );
  }
  return <JoinForm token={token} />;
}

function JoinForm({ token }: { token: string }) {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values = {
      pin: String(form.get("pin") ?? ""),
      confirmPin: String(form.get("confirmPin") ?? ""),
    };
    const next = checkPasswordAndPin(values);
    setErrors(next);
    if (Object.keys(next).length) return;

    setPending(true);
    try {
      const company = await webApi.joinInvitation(token, {
        pin: values.pin,
        ...(phone && { phone }),
      });
      router.replace(staffHome(company.id));
    } catch (error) {
      if (isApiError(error, "MEMBER_EXISTS")) {
        setErrors({ form: "You're already part of this business." });
      } else {
        setErrors(errorsFor(error, ["pin", "phone"] as const));
      }
      setPending(false);
    }
  }

  return (
    <form noValidate onSubmit={onSubmit}>
      <FieldGroup>
        <Field data-invalid={!!errors.phone}>
          <FieldLabel htmlFor="phone">Work phone (optional)</FieldLabel>
          <PhoneInput
            id="phone"
            value={phone}
            onChange={setPhone}
            disabled={pending}
            invalid={!!errors.phone}
          />
          <FieldError>{errors.phone}</FieldError>
        </Field>
        <PinFields errors={errors} disabled={pending} />
        {errors.form ? <FieldError>{errors.form}</FieldError> : null}
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <Spinner /> : null}
          Accept the invitation
        </Button>
      </FieldGroup>
    </form>
  );
}
