"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { CheckIcon } from "lucide-react";
import { Row, Section } from "@/components/app/business/business-parts";
import { CountryFlag } from "@/components/app/business/country-select";
import { PhoneInput } from "@/components/app/business/phone-input";
import { isPlanError, PlanNotice } from "@/components/app/business/plan-notice";
import { useBusinesses } from "@/components/app/businesses";
import { EMAIL, errorsFor } from "@/components/auth/shared";
import { Button } from "@/components/ui/button";
import {
  Field,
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
import { companiesApi } from "@/lib/api";
import type { Company, CompanyUpdate } from "@/lib/api";
import {
  BUSINESS_TYPES,
  CURRENCY_NAMES,
  countryInfo,
  timezoneLabel,
} from "@/lib/business";
import type { BusinessType } from "@/lib/business";

const NAME_MAX = 120;
const CITY_MAX = 100;
const ADDRESS_MAX = 255;
const EMAIL_MAX = 254;
const E164 = /^\+[1-9]\d{6,14}$/;

const FIELDS = [
  "name",
  "businessType",
  "city",
  "address",
  "timezone",
  "contactEmail",
  "contactPhone",
] as const;

type FieldName = (typeof FIELDS)[number];
type Values = Record<FieldName, string>;
type Errors = Partial<Record<FieldName | "form", string>>;

const cleanPhone = (value: string) => value.replace(/[\s().-]/g, "");

const fromCompany = (company: Company): Values => ({
  name: company.name,
  businessType: company.businessType,
  city: company.city,
  address: company.address ?? "",
  timezone: company.timezone,
  contactEmail: company.contactEmail ?? "",
  contactPhone: company.contactPhone ?? "",
});

function normalise(values: Values): Values {
  return {
    name: values.name.trim(),
    businessType: values.businessType,
    city: values.city.trim(),
    address: values.address.trim(),
    timezone: values.timezone,
    contactEmail: values.contactEmail.trim(),
    contactPhone: cleanPhone(values.contactPhone),
  };
}

function validate(v: Values): Errors {
  const errors: Errors = {};
  if (!v.name) errors.name = "Enter your business name.";
  else if (v.name.length > NAME_MAX)
    errors.name = `Use at most ${NAME_MAX} characters.`;
  if (!v.city) errors.city = "Enter the city.";
  if (v.contactEmail && !EMAIL.test(v.contactEmail))
    errors.contactEmail = "Enter a valid email address.";
  if (v.contactPhone && !E164.test(v.contactPhone))
    errors.contactPhone = "Enter a valid phone number.";
  return errors;
}

/** Only the fields that changed. Empty strings clear optional fields. */
function changesFrom(initial: Values, next: Values): CompanyUpdate {
  const changes: CompanyUpdate = {};
  for (const field of FIELDS) {
    if (next[field] !== initial[field]) {
      (changes as Record<string, string>)[field] = next[field];
    }
  }
  return changes;
}

export function BusinessSettings({
  company,
  onSaved,
}: {
  company: Company;
  onSaved: (company: Company) => void;
}) {
  const [saved, setSaved] = useState(false);
  const [resets, setResets] = useState(0);

  // A new key after a save or a discard resets the form (and the phone
  // input, which keeps its own state) to what the server stored.
  return (
    <SettingsForm
      key={`${company.updatedAt}:${resets}`}
      company={company}
      saved={saved}
      onSaved={(next) => {
        setSaved(true);
        onSaved(next);
      }}
      onDiscard={() => {
        setSaved(false);
        setResets((n) => n + 1);
      }}
    />
  );
}

function SettingsForm({
  company,
  saved,
  onSaved,
  onDiscard,
}: {
  company: Company;
  saved: boolean;
  onSaved: (company: Company) => void;
  onDiscard: () => void;
}) {
  const { reload } = useBusinesses();
  const [initial] = useState(() => normalise(fromCompany(company)));
  const [values, setValues] = useState<Values>(() => fromCompany(company));
  const [errors, setErrors] = useState<Errors>({});
  const [planError, setPlanError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);

  const country = countryInfo(company.country);
  const changes = changesFrom(initial, normalise(values));
  const dirty = Object.keys(changes).length > 0;

  function set(field: FieldName, value: string) {
    setValues((v) => ({ ...v, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined, form: undefined }));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !dirty) return;
    const found = validate(normalise(values));
    if (Object.values(found).some(Boolean)) {
      setErrors(found);
      return;
    }

    setPending(true);
    setErrors({});
    try {
      const next = await companiesApi.update(company.id, changes);
      // The name and type also show in the sidebar and on the home page.
      await reload().catch(() => undefined);
      onSaved(next);
    } catch (err) {
      setPlanError(isPlanError(err) ? err : null);
      setErrors(isPlanError(err) ? {} : errorsFor(err, FIELDS));
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-10">
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-3">
        <h2 className="text-sm font-medium">Business details</h2>
        <div className="border bg-card p-4">
          <FieldGroup>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={!!errors.name}>
                <FieldLabel htmlFor="settings-name">Business name</FieldLabel>
                <Input
                  id="settings-name"
                  autoComplete="organization"
                  maxLength={NAME_MAX}
                  value={values.name}
                  onChange={(e) => set("name", e.target.value)}
                  aria-invalid={!!errors.name}
                  disabled={pending}
                />
                <FieldError>{errors.name}</FieldError>
              </Field>

              <Field data-invalid={!!errors.businessType}>
                <FieldLabel htmlFor="settings-type">
                  Type of business
                </FieldLabel>
                <NativeSelect
                  id="settings-type"
                  className="w-full"
                  value={values.businessType}
                  onChange={(e) =>
                    set("businessType", e.target.value as BusinessType)
                  }
                  disabled={pending}
                >
                  {BUSINESS_TYPES.map((t) => (
                    <NativeSelectOption key={t.value} value={t.value}>
                      {t.label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                <FieldError>{errors.businessType}</FieldError>
              </Field>

              <Field data-invalid={!!errors.city}>
                <FieldLabel htmlFor="settings-city">City</FieldLabel>
                <Input
                  id="settings-city"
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
                <FieldLabel htmlFor="settings-address">
                  Address <Optional />
                </FieldLabel>
                <Input
                  id="settings-address"
                  autoComplete="street-address"
                  maxLength={ADDRESS_MAX}
                  value={values.address}
                  onChange={(e) => set("address", e.target.value)}
                  aria-invalid={!!errors.address}
                  disabled={pending}
                />
                <FieldError>{errors.address}</FieldError>
              </Field>

              <Field data-invalid={!!errors.contactEmail}>
                <FieldLabel htmlFor="settings-email">
                  Business email <Optional />
                </FieldLabel>
                <Input
                  id="settings-email"
                  type="email"
                  autoComplete="email"
                  placeholder="contact@business.com"
                  maxLength={EMAIL_MAX}
                  value={values.contactEmail}
                  onChange={(e) => set("contactEmail", e.target.value)}
                  aria-invalid={!!errors.contactEmail}
                  disabled={pending}
                />
                <FieldError>{errors.contactEmail}</FieldError>
              </Field>

              <Field data-invalid={!!errors.contactPhone}>
                <FieldLabel htmlFor="settings-phone">
                  Business phone <Optional />
                </FieldLabel>
                <PhoneInput
                  id="settings-phone"
                  value={values.contactPhone}
                  onChange={(phone) => set("contactPhone", phone)}
                  defaultCountry={company.country}
                  invalid={!!errors.contactPhone}
                  disabled={pending}
                />
                <FieldError>{errors.contactPhone}</FieldError>
              </Field>
            </div>

            {country && country.timezones.length > 1 ? (
              <Field data-invalid={!!errors.timezone}>
                <FieldLabel htmlFor="settings-timezone">Time zone</FieldLabel>
                <NativeSelect
                  id="settings-timezone"
                  className="w-full"
                  value={values.timezone}
                  onChange={(e) => set("timezone", e.target.value)}
                  aria-invalid={!!errors.timezone}
                  disabled={pending}
                >
                  {country.timezones.map((tz) => (
                    <NativeSelectOption key={tz} value={tz}>
                      {timezoneLabel(tz)}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                <FieldDescription>
                  Sales and reports follow this time zone.
                </FieldDescription>
                <FieldError>{errors.timezone}</FieldError>
              </Field>
            ) : null}

            {errors.form ? <FieldError>{errors.form}</FieldError> : null}
            {planError ? (
              <PlanNotice company={company} error={planError} />
            ) : null}
          </FieldGroup>

          <div className="mt-6 flex items-center justify-end gap-2 border-t pt-4">
            {saved && !dirty ? (
              <span className="mr-auto inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <CheckIcon className="size-3.5" />
                Saved
              </span>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              disabled={!dirty || pending}
              onClick={onDiscard}
            >
              Discard
            </Button>
            <Button type="submit" disabled={!dirty || pending}>
              {pending ? <Spinner /> : null}
              Save changes
            </Button>
          </div>
        </div>
      </form>

      <Section
        title="Country and currency"
        description="These were set when the business was created and can't be changed."
      >
        <Row label="Country">
          {country ? (
            <span className="inline-flex items-center gap-1.5">
              <CountryFlag code={country.code} size={14} />
              {country.name}
            </span>
          ) : (
            company.country
          )}
        </Row>
        <Row label="Main currency">
          {CURRENCY_NAMES[company.currency]} ({company.currency})
        </Row>
        <Row label="Also accepts">
          {company.secondaryCurrencies.length
            ? company.secondaryCurrencies.join(", ")
            : "None"}
        </Row>
        {country && country.timezones.length === 1 ? (
          <Row label="Time zone">{timezoneLabel(company.timezone)}</Row>
        ) : null}
      </Section>
    </div>
  );
}

function Optional() {
  return <span className="font-normal text-muted-foreground">(optional)</span>;
}
