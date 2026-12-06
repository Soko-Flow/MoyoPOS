"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import {
  canManageRole,
  ROLE_DESCRIPTIONS,
  ROLE_ORDER,
  roleLabel,
} from "@/components/app/business/business-parts";
import { isPlanError, PlanNotice } from "@/components/app/business/plan-notice";
import { needsReauth } from "@/components/app/security/reauth-form";
import { errorsFor } from "@/components/auth/shared";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { companiesApi } from "@/lib/api";
import type {
  ApiError,
  Company,
  CompanyRole,
  Establishment,
  Member,
} from "@/lib/api";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Places = { all: boolean; ids: string[] };

/** Roles the signed-in member may give. */
export const assignableRoles = (company: Company) =>
  ROLE_ORDER.filter((role) => canManageRole(company.role, role));

function RoleField({
  company,
  value,
  onChange,
  disabled,
  error,
}: {
  company: Company;
  value: CompanyRole;
  onChange: (role: CompanyRole) => void;
  disabled: boolean;
  error?: string;
}) {
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor="member-role">Role</FieldLabel>
      <NativeSelect
        id="member-role"
        className="w-full"
        value={value}
        onChange={(e) => onChange(e.target.value as CompanyRole)}
        disabled={disabled}
      >
        {assignableRoles(company).map((role) => (
          <NativeSelectOption key={role} value={role}>
            {roleLabel(role)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <FieldDescription>{ROLE_DESCRIPTIONS[value]}</FieldDescription>
      <FieldError>{error}</FieldError>
    </Field>
  );
}

function PlacesField({
  locations,
  value,
  onChange,
  disabled,
  error,
}: {
  locations: Establishment[];
  value: Places;
  onChange: (value: Places) => void;
  disabled: boolean;
  error?: string;
}) {
  const toggle = (id: string, checked: boolean) =>
    onChange({
      all: false,
      ids: checked
        ? [...value.ids, id]
        : value.ids.filter((current) => current !== id),
    });

  return (
    <div className="flex flex-col gap-3">
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel htmlFor="member-all">All locations</FieldLabel>
          <FieldDescription>Includes locations you add later.</FieldDescription>
        </FieldContent>
        <Switch
          id="member-all"
          checked={value.all}
          onCheckedChange={(checked) =>
            onChange({ all: checked, ids: checked ? [] : value.ids })
          }
          disabled={disabled}
        />
      </Field>
      {!value.all ? (
        <Field data-invalid={!!error}>
          <FieldLabel>Works at</FieldLabel>
          {locations.length ? (
            <div className="flex max-h-48 flex-col divide-y overflow-y-auto border">
              {locations.map((place) => {
                const id = `member-place-${place.id}`;
                return (
                  <label
                    key={place.id}
                    htmlFor={id}
                    className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm"
                  >
                    <Checkbox
                      id={id}
                      checked={value.ids.includes(place.id)}
                      onCheckedChange={(checked) =>
                        toggle(place.id, checked === true)
                      }
                      disabled={disabled}
                    />
                    <span className="truncate">{place.name}</span>
                    {!place.isActive ? (
                      <span className="text-xs text-muted-foreground">
                        Inactive
                      </span>
                    ) : null}
                  </label>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              This business has no locations yet. Choose all locations, or add
              one first.
            </p>
          )}
          <FieldError>{error}</FieldError>
        </Field>
      ) : null}
    </div>
  );
}

function checkPlaces(places: Places): string | undefined {
  return !places.all && places.ids.length === 0
    ? "Choose at least one location, or all of them."
    : undefined;
}

type FormProps = {
  company: Company;
  locations: Establishment[];
  onCancel: () => void;
  onReauth: (error: ApiError, retry: () => void) => void;
};

export function InviteForm({
  company,
  locations,
  onCancel,
  onReauth,
  onInvited,
}: FormProps & { onInvited: (emailQueued: boolean) => void }) {
  const roles = assignableRoles(company);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<CompanyRole>(
    roles.includes("CASHIER") ? "CASHIER" : roles[0],
  );
  const [places, setPlaces] = useState<Places>({
    all: locations.length <= 1,
    ids: [],
  });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [planError, setPlanError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);

  async function send() {
    setPending(true);
    try {
      const invitation = await companiesApi.invite(company.id, {
        email: email.trim(),
        role,
        allEstablishments: places.all,
        establishmentIds: places.all ? [] : places.ids,
      });
      onInvited(invitation.emailQueued);
    } catch (err) {
      setPlanError(isPlanError(err) ? err : null);
      if (needsReauth(err)) onReauth(err, () => void send());
      else if (isPlanError(err)) setErrors({});
      else
        setErrors(
          errorsFor(err, ["email", "role", "establishmentIds"] as const),
        );
      setPending(false);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Record<string, string | undefined> = {
      email: EMAIL.test(email.trim()) ? undefined : "Enter a valid email.",
      establishmentIds: checkPlaces(places),
    };
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    void send();
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex min-h-0 flex-col">
      <DialogHeader>
        <DialogTitle>Invite to the team</DialogTitle>
        <DialogDescription>
          We&apos;ll email a link. They accept it on moyopos.com, set a password
          and the PIN they use on {company.name}&apos;s computers.
        </DialogDescription>
      </DialogHeader>
      <DialogBody>
        <FieldGroup>
          <Field data-invalid={!!errors.email}>
            <FieldLabel htmlFor="member-email">Email</FieldLabel>
            <Input
              id="member-email"
              type="email"
              autoFocus
              autoComplete="off"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={!!errors.email}
              disabled={pending}
            />
            <FieldError>{errors.email}</FieldError>
          </Field>
          <RoleField
            company={company}
            value={role}
            onChange={setRole}
            disabled={pending}
            error={errors.role}
          />
          <PlacesField
            locations={locations}
            value={places}
            onChange={setPlaces}
            disabled={pending}
            error={errors.establishmentIds}
          />
          {errors.form ? <FieldError>{errors.form}</FieldError> : null}
          {planError ? (
            <PlanNotice company={company} error={planError} />
          ) : null}
        </FieldGroup>
      </DialogBody>
      <DialogFooter>
        <Button
          type="button"
          variant="ghost"
          onClick={onCancel}
          disabled={pending}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? <Spinner /> : null}
          Send invitation
        </Button>
      </DialogFooter>
    </form>
  );
}

export function EditMemberForm({
  company,
  locations,
  member,
  onCancel,
  onReauth,
  onSaved,
}: FormProps & { member: Member; onSaved: () => void }) {
  const [role, setRole] = useState<CompanyRole>(member.role);
  const [places, setPlaces] = useState<Places>({
    all: member.allEstablishments,
    ids: member.establishments.map((e) => e.id),
  });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [pending, setPending] = useState(false);

  async function save() {
    const sameIds =
      [...places.ids].sort().join() ===
      member.establishments
        .map((e) => e.id)
        .sort()
        .join();
    const changes = {
      ...(role !== member.role && { role }),
      ...(places.all !== member.allEstablishments && {
        allEstablishments: places.all,
      }),
      ...(!places.all && !sameIds && { establishmentIds: places.ids }),
    };
    if (!Object.keys(changes).length) {
      onSaved();
      return;
    }
    setPending(true);
    try {
      await companiesApi.updateMember(company.id, member.id, changes);
      onSaved();
    } catch (err) {
      if (needsReauth(err)) onReauth(err, () => void save());
      else setErrors(errorsFor(err, ["role", "establishmentIds"] as const));
      setPending(false);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const placesError = checkPlaces(places);
    setErrors({ establishmentIds: placesError });
    if (placesError) return;
    void save();
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex min-h-0 flex-col">
      <DialogHeader>
        <DialogTitle>Edit {member.name}</DialogTitle>
        <DialogDescription>
          Change what {member.name} can do and where.
        </DialogDescription>
      </DialogHeader>
      <DialogBody>
        <FieldGroup>
          <RoleField
            company={company}
            value={role}
            onChange={setRole}
            disabled={pending}
            error={errors.role}
          />
          <PlacesField
            locations={locations}
            value={places}
            onChange={setPlaces}
            disabled={pending}
            error={errors.establishmentIds}
          />
          {errors.form ? <FieldError>{errors.form}</FieldError> : null}
        </FieldGroup>
      </DialogBody>
      <DialogFooter>
        <Button
          type="button"
          variant="ghost"
          onClick={onCancel}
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
  );
}
