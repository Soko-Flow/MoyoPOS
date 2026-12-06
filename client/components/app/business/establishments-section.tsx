"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  MapIcon,
  MapPinIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { can, typeLabel } from "@/components/app/business/business-parts";
import { TYPE_ICONS } from "@/components/app/business/create-business-form";
import { PhoneInput } from "@/components/app/business/phone-input";
import {
  isPlanError,
  PlanNotice,
  planUsage,
  UpgradeButton,
  UsageLine,
} from "@/components/app/business/plan-notice";
import { errorsFor, messageFor } from "@/components/auth/shared";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { companiesApi, isApiError } from "@/lib/api";
import type {
  Company,
  Establishment,
  EstablishmentInput,
  EstablishmentUpdate,
  Subscription,
} from "@/lib/api";
import { BUSINESS_TYPES } from "@/lib/business";
import type { BusinessType } from "@/lib/business";
import { cn } from "@/lib/utils";

type Filter = "all" | "active" | "inactive";

const NAME_MAX = 120;
const CITY_MAX = 100;
const ADDRESS_MAX = 255;
const E164 = /^\+[1-9]\d{6,14}$/;

const cleanPhone = (value: string) => value.replace(/[\s().-]/g, "");

export function EstablishmentsSection({
  company,
  subscription,
}: {
  company: Company;
  /** For the "2 of 3 locations" line; hidden while it loads. */
  subscription?: Subscription | null;
}) {
  const manage = can(company, "establishments.manage");
  const [filter, setFilter] = useState<Filter>("all");
  const [nonce, setNonce] = useState(0);
  const [data, setData] = useState<{
    key: string;
    items: Establishment[];
  } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(
    null,
  );
  const [editing, setEditing] = useState<Establishment | "new" | null>(null);

  // The whole list is loaded and filtered here: the form also needs every
  // location to warn about a repeated address.
  const key = `${company.id}:${nonce}`;

  useEffect(() => {
    let active = true;
    companiesApi.establishments(company.id).then(
      (items) => {
        if (active) setData({ key, items });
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
  const all = data?.items ?? [];
  const items =
    filter === "all"
      ? all
      : all.filter((item) => item.isActive === (filter === "active"));

  // The plan counts active locations, like the server's limit check.
  const usage = planUsage(
    subscription,
    "establishments",
    all.filter((item) => item.isActive).length,
  );
  const full = usage.full;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium">Locations</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Each location is a place with its own address, like a shop or a
            branch of {company.name}.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <NativeSelect
            size="sm"
            value={filter}
            onChange={(e) => setFilter(e.target.value as Filter)}
            aria-label="Show locations"
          >
            <NativeSelectOption value="all">All</NativeSelectOption>
            <NativeSelectOption value="active">Active</NativeSelectOption>
            <NativeSelectOption value="inactive">Inactive</NativeSelectOption>
          </NativeSelect>
          <Button
            variant="ghost"
            size="sm"
            disabled={loading}
            onClick={() => setNonce((n) => n + 1)}
            aria-label="Refresh"
          >
            <RefreshCwIcon className={cn(loading && "animate-spin")} />
          </Button>
          {/* At the plan's limit, adding would only fail: offer the upgrade
              instead (owners), or nothing (the line below says why). */}
          {manage && full ? (
            can(company, "billing.manage") ? (
              <UpgradeButton company={company} />
            ) : null
          ) : manage ? (
            <Button size="sm" onClick={() => setEditing("new")}>
              <PlusIcon />
              Add location
            </Button>
          ) : null}
        </div>
      </div>

      {data ? (
        <UsageLine
          company={company}
          usage={usage}
          noun={{ one: "location", many: "locations" }}
        />
      ) : null}

      {loading && !data ? (
        <div className="flex flex-col gap-3 border bg-card px-4 py-3.5">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : failed && !data ? (
        <p className="border bg-card px-4 py-3.5 text-xs text-destructive">
          {failed}
        </p>
      ) : items.length === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <MapPinIcon />
            </EmptyMedia>
            <EmptyTitle>
              {filter === "all" ? "No locations yet" : `No ${filter} locations`}
            </EmptyTitle>
            <EmptyDescription>
              {filter === "all"
                ? "Add each place where you work, like a shop or a branch."
                : "Change the filter to see your other locations."}
            </EmptyDescription>
          </EmptyHeader>
          {manage && filter === "all" ? (
            <EmptyContent>
              <Button onClick={() => setEditing("new")}>
                <PlusIcon />
                Add location
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      ) : (
        <div
          className={cn(
            "divide-y border bg-card transition-opacity",
            loading && "opacity-60",
          )}
        >
          {items.map((item) => {
            const Icon = TYPE_ICONS[item.type];
            const details = [typeLabel(item.type), item.city, item.address]
              .filter(Boolean)
              .join(" · ");
            return (
              <div
                key={item.id}
                className="flex items-center justify-between gap-6 px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center border bg-muted/40">
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm">
                      <span
                        className={cn(
                          "truncate",
                          !item.isActive && "text-muted-foreground",
                        )}
                      >
                        {item.name}
                      </span>
                      {!item.isActive ? (
                        <Badge variant="outline" className="font-normal">
                          Inactive
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {[details, item.phone].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {mapUrl(item) ? (
                    <a
                      href={mapUrl(item) ?? undefined}
                      target="_blank"
                      rel="noreferrer"
                      title={
                        item.geoPrecision === "CITY"
                          ? "Approximate: the address wasn't found, this is the city centre"
                          : "Open on OpenStreetMap"
                      }
                      className={buttonVariants({
                        variant: "ghost",
                        size: "sm",
                      })}
                    >
                      <MapIcon />
                      {item.geoPrecision === "CITY" ? "City on map" : "Map"}
                    </a>
                  ) : null}
                  {manage ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setEditing(item)}
                    >
                      <PencilIcon />
                      Edit
                    </Button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {failed && data ? (
        <p className="text-xs text-destructive">{failed}</p>
      ) : null}

      <p className="text-xs text-muted-foreground">
        Restaurant, bar or pool inside the same place? Don&apos;t add it as a
        location: it will be a service of that location (coming soon). Map
        positions come from the address, using © OpenStreetMap contributors.
      </p>

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      >
        <DialogContent>
          {editing ? (
            <EstablishmentForm
              key={editing === "new" ? "new" : editing.id}
              company={company}
              establishment={editing === "new" ? null : editing}
              others={all.filter(
                (item) => editing === "new" || item.id !== editing.id,
              )}
              onCancel={() => setEditing(null)}
              onSaved={() => {
                setEditing(null);
                setNonce((n) => n + 1);
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}

const FIELDS = ["name", "type", "city", "address", "phone"] as const;
type FieldName = (typeof FIELDS)[number];
type Errors = Partial<Record<FieldName | "form", string>>;

function EstablishmentForm({
  company,
  establishment,
  others,
  onCancel,
  onSaved,
}: {
  company: Company;
  establishment: Establishment | null;
  /** The company's other locations, to warn about a repeated address. */
  others: Establishment[];
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [values, setValues] = useState({
    name: establishment?.name ?? "",
    type: establishment?.type ?? company.businessType,
    city: establishment?.city ?? (establishment ? "" : company.city),
    address: establishment?.address ?? "",
    phone: establishment?.phone ?? "",
    isActive: establishment?.isActive ?? true,
  });
  const [errors, setErrors] = useState<Errors>({});
  const [planError, setPlanError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);

  // Same city and street address as another location: probably the same
  // place, which should become a service of it rather than a new location.
  const sameAddress = values.address.trim()
    ? others.find(
        (other) =>
          normalise(other.address) === normalise(values.address) &&
          normalise(other.city) === normalise(values.city),
      )
    : undefined;
  const addressChanged =
    !establishment ||
    normalise(values.address) !== normalise(establishment.address) ||
    normalise(values.city) !== normalise(establishment.city);

  function set<K extends keyof typeof values>(
    field: K,
    value: (typeof values)[K],
  ) {
    setValues((v) => ({ ...v, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined, form: undefined }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const name = values.name.trim();
    const city = values.city.trim();
    const address = values.address.trim();
    const phone = cleanPhone(values.phone);

    const found: Errors = {};
    if (!name) found.name = "Enter a name for this location.";
    if (phone && !E164.test(phone)) found.phone = "Enter a valid phone number.";
    if (Object.keys(found).length) {
      setErrors(found);
      return;
    }

    setPending(true);
    setErrors({});
    try {
      if (establishment) {
        const changes: EstablishmentUpdate = {};
        if (name !== establishment.name) changes.name = name;
        if (values.type !== establishment.type) changes.type = values.type;
        if (city !== (establishment.city ?? "")) changes.city = city;
        if (address !== (establishment.address ?? ""))
          changes.address = address;
        if (phone !== (establishment.phone ?? "")) changes.phone = phone;
        if (values.isActive !== establishment.isActive)
          changes.isActive = values.isActive;
        if (Object.keys(changes).length) {
          await companiesApi.updateEstablishment(
            company.id,
            establishment.id,
            changes,
          );
        }
      } else {
        const input: EstablishmentInput = {
          name,
          type: values.type,
          ...(city && { city }),
          ...(address && { address }),
          ...(phone && { phone }),
        };
        await companiesApi.createEstablishment(company.id, input);
      }
      onSaved();
    } catch (err) {
      setPlanError(isPlanError(err) ? err : null);
      setErrors(
        isPlanError(err)
          ? {}
          : isApiError(err, "ESTABLISHMENT_EXISTS")
            ? { name: messageFor(err) }
            : errorsFor(err, FIELDS),
      );
      setPending(false);
    }
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex min-h-0 flex-col">
      <DialogHeader>
        <DialogTitle>
          {establishment ? "Edit location" : "Add location"}
        </DialogTitle>
        <DialogDescription>
          {establishment
            ? `Change the details of ${establishment.name}.`
            : `A place where ${company.name} works, at its own address.`}
        </DialogDescription>
      </DialogHeader>
      <DialogBody>
        <FieldGroup>
          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor="location-name">Name</FieldLabel>
            <Input
              id="location-name"
              autoFocus
              placeholder="Kivu Lodge – Gisenyi"
              maxLength={NAME_MAX}
              value={values.name}
              onChange={(e) => set("name", e.target.value)}
              aria-invalid={!!errors.name}
              disabled={pending}
            />
            <FieldError>{errors.name}</FieldError>
          </Field>

          <Field data-invalid={!!errors.type}>
            <FieldLabel htmlFor="location-type">Type</FieldLabel>
            <NativeSelect
              id="location-type"
              className="w-full"
              value={values.type}
              onChange={(e) => set("type", e.target.value as BusinessType)}
              disabled={pending}
            >
              {BUSINESS_TYPES.map((t) => (
                <NativeSelectOption key={t.value} value={t.value}>
                  {t.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <FieldError>{errors.type}</FieldError>
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={!!errors.city}>
              <FieldLabel htmlFor="location-city">
                City <Optional />
              </FieldLabel>
              <Input
                id="location-city"
                autoComplete="address-level2"
                maxLength={CITY_MAX}
                value={values.city}
                onChange={(e) => set("city", e.target.value)}
                aria-invalid={!!errors.city}
                disabled={pending}
              />
              <FieldError>{errors.city}</FieldError>
            </Field>

            <Field data-invalid={!!errors.address}>
              <FieldLabel htmlFor="location-address">
                Address <Optional />
              </FieldLabel>
              <Input
                id="location-address"
                autoComplete="street-address"
                maxLength={ADDRESS_MAX}
                value={values.address}
                onChange={(e) => set("address", e.target.value)}
                aria-invalid={!!errors.address}
                disabled={pending}
              />
              <FieldError>{errors.address}</FieldError>
            </Field>
          </div>

          {sameAddress ? (
            <p className="flex gap-2 border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
              <TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
              <span>
                {sameAddress.name} has this address. If this is part of the same
                place, like its restaurant or pool, it should be a service of{" "}
                {sameAddress.name} instead (coming soon).
              </span>
            </p>
          ) : null}

          <PositionNote
            establishment={establishment}
            changed={addressChanged}
          />

          <Field data-invalid={!!errors.phone}>
            <FieldLabel htmlFor="location-phone">
              Phone <Optional />
            </FieldLabel>
            <PhoneInput
              id="location-phone"
              value={values.phone}
              onChange={(phone) => set("phone", phone)}
              defaultCountry={company.country}
              invalid={!!errors.phone}
              disabled={pending}
            />
            <FieldError>{errors.phone}</FieldError>
          </Field>

          {establishment ? (
            <Field orientation="horizontal">
              <FieldContent>
                <FieldLabel htmlFor="location-active">Active</FieldLabel>
                <FieldDescription>
                  Turn this off for a location that has closed. You can turn it
                  back on later.
                </FieldDescription>
              </FieldContent>
              <Switch
                id="location-active"
                checked={values.isActive}
                onCheckedChange={(checked) => set("isActive", checked)}
                disabled={pending}
              />
            </Field>
          ) : null}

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
          {establishment ? "Save" : "Add location"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Optional() {
  return <span className="font-normal text-muted-foreground">(optional)</span>;
}

const normalise = (value: string | null | undefined) =>
  (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");

function mapUrl(item: Establishment): string | null {
  if (item.latitude === null || item.longitude === null) return null;
  const zoom = item.geoPrecision === "CITY" ? 13 : 17;
  return `https://www.openstreetmap.org/?mlat=${item.latitude}&mlon=${item.longitude}#map=${zoom}/${item.latitude}/${item.longitude}`;
}

/** Where the map position comes from, under the address fields. */
function PositionNote({
  establishment,
  changed,
}: {
  establishment: Establishment | null;
  changed: boolean;
}) {
  let text: string;
  if (changed) {
    text =
      "The map position is looked up from the city and address when you save.";
  } else if (!establishment || establishment.latitude === null) {
    text =
      "No map position: the city wasn't found. Check its spelling and save again.";
  } else if (establishment.geoPrecision === "CITY") {
    text =
      "The address wasn't found, so the map shows the city centre. A street name or a well-known landmark can help.";
  } else {
    text = `Map position found from the address: ${establishment.latitude.toFixed(5)}, ${establishment.longitude?.toFixed(5)}.`;
  }

  return (
    <p className="-mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
      <MapPinIcon className="mt-0.5 size-3.5 shrink-0" />
      {text}
    </p>
  );
}
