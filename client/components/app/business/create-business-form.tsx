"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  BedDoubleIcon,
  CheckIcon,
  PillIcon,
  ScissorsIcon,
  ShoppingBagIcon,
  ShoppingCartIcon,
  StoreIcon,
  UtensilsCrossedIcon,
  WineIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  CountryFlag,
  CountrySelect,
} from "@/components/app/business/country-select";
import { PhoneInput } from "@/components/app/business/phone-input";
import { EMAIL, ENTER, messageFor } from "@/components/auth/shared";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { toApiError } from "@/lib/api";
import {
  BUSINESS_TYPES,
  CURRENCY_NAMES,
  countryInfo,
  currenciesFor,
  timezoneLabel,
} from "@/lib/business";
import type {
  BusinessType,
  CountryCode,
  CreateBusinessValues,
  CurrencyCode,
} from "@/lib/business";
import { cn } from "@/lib/utils";

const NAME_MAX = 120;
const CITY_MAX = 100;
const ADDRESS_MAX = 255;
const EMAIL_MAX = 254;
const E164 = /^\+[1-9]\d{6,14}$/;

export const TYPE_ICONS: Record<BusinessType, LucideIcon> = {
  RESTAURANT: UtensilsCrossedIcon,
  HOTEL: BedDoubleIcon,
  BAR: WineIcon,
  SHOP: ShoppingBagIcon,
  SUPERMARKET: ShoppingCartIcon,
  PHARMACY: PillIcon,
  SALON: ScissorsIcon,
  OTHER: StoreIcon,
};

type FormState = {
  name: string;
  businessType: BusinessType | "";
  country: CountryCode | "";
  city: string;
  address: string;
  timezone: string;
  contactEmail: string;
  contactPhone: string;
  currency: CurrencyCode | "";
  secondaryCurrencies: CurrencyCode[];
};

type FieldName = keyof FormState;
type Errors = Partial<Record<FieldName | "form", string>>;

const EMPTY: FormState = {
  name: "",
  businessType: "",
  country: "",
  city: "",
  address: "",
  timezone: "",
  contactEmail: "",
  contactPhone: "",
  currency: "",
  secondaryCurrencies: [],
};

type StepId =
  "name" | "type" | "country" | "location" | "contact" | "currency" | "review";

const STEPS: readonly {
  id: StepId;
  label: string;
  title: string;
  description: string;
  fields: readonly FieldName[];
}[] = [
  {
    id: "name",
    label: "Name",
    title: "What's your business called?",
    description: "Use the name your customers know. It appears on receipts.",
    fields: ["name"],
  },
  {
    id: "type",
    label: "Type",
    title: "What kind of business is it?",
    description: "Moyo adapts its tools to the way you work.",
    fields: ["businessType"],
  },
  {
    id: "country",
    label: "Country",
    title: "Which country is it in?",
    description:
      "Your country sets the currencies and time zone you can use. You can't change it later.",
    fields: ["country"],
  },
  {
    id: "location",
    label: "Location",
    title: "Where can customers find you?",
    description: "The city and address of your business.",
    fields: ["city", "address", "timezone"],
  },
  {
    id: "contact",
    label: "Contact",
    title: "How can customers reach you?",
    description: "Optional. You can add these later.",
    fields: ["contactEmail", "contactPhone"],
  },
  {
    id: "currency",
    label: "Currency",
    title: "Which currency do you sell in?",
    description:
      "Prices, sales and reports use the main currency. You can't change it later.",
    fields: ["currency", "secondaryCurrencies"],
  },
  {
    id: "review",
    label: "Review",
    title: "Check your details",
    description: "Make sure everything is right before you create it.",
    fields: [],
  },
];

const REVIEW = STEPS.length - 1;
const stepIndex = (id: StepId) => STEPS.findIndex((s) => s.id === id);

const cleanPhone = (value: string) => value.replace(/[\s().-]/g, "");
const hasErrors = (errors: Errors) => Object.values(errors).some(Boolean);

function validate(v: FormState): Errors {
  const errors: Errors = {};
  const name = v.name.trim();
  if (!name) errors.name = "Enter your business name.";
  else if (name.length > NAME_MAX)
    errors.name = `Use at most ${NAME_MAX} characters.`;
  if (!v.businessType)
    errors.businessType = "Choose what kind of business it is.";
  if (!v.country) errors.country = "Choose a country.";
  if (!v.city.trim()) errors.city = "Enter the city.";
  if (v.country && !v.timezone) errors.timezone = "Choose a time zone.";
  const email = v.contactEmail.trim();
  if (email && !EMAIL.test(email))
    errors.contactEmail = "Enter a valid email address.";
  const phone = cleanPhone(v.contactPhone);
  if (phone && !E164.test(phone))
    errors.contactPhone = "Enter a valid phone number.";
  const allowed = currenciesFor(v.country);
  if (!v.currency || !allowed.includes(v.currency))
    errors.currency = "Choose your main currency.";
  if (
    v.secondaryCurrencies.some((c) => c === v.currency || !allowed.includes(c))
  )
    errors.secondaryCurrencies = "Pick other currencies than the main one.";
  return errors;
}

function errorsForStep(index: number, v: FormState): Errors {
  const all = validate(v);
  const result: Errors = {};
  for (const field of STEPS[index].fields) {
    if (all[field]) result[field] = all[field];
  }
  return result;
}

const firstStepWithError = (errors: Errors) =>
  STEPS.findIndex((step) => step.fields.some((field) => errors[field]));

function toValues(v: FormState): CreateBusinessValues {
  const address = v.address.trim();
  const contactEmail = v.contactEmail.trim();
  const contactPhone = cleanPhone(v.contactPhone);
  return {
    name: v.name.trim(),
    businessType: v.businessType as BusinessType,
    country: v.country as CountryCode,
    city: v.city.trim(),
    timezone: v.timezone,
    currency: v.currency as CurrencyCode,
    secondaryCurrencies: v.secondaryCurrencies,
    ...(address && { address }),
    ...(contactEmail && { contactEmail }),
    ...(contactPhone && { contactPhone }),
  };
}

export function CreateBusinessForm({
  onSubmit,
  onCancel,
}: {
  onSubmit?: (values: CreateBusinessValues) => Promise<void>;
  onCancel?: () => void;
}) {
  const [values, setValues] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [pending, setPending] = useState(false);
  const [index, setIndex] = useState(0);
  const [furthest, setFurthest] = useState(0);
  const [editing, setEditing] = useState(false);

  const step = STEPS[index];
  const country = countryInfo(values.country);
  const currencies = currenciesFor(values.country);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (step.id === "type" || step.id === "currency" || step.id === "review") {
      headingRef.current?.focus();
    }
  }, [step.id]);

  function set<K extends FieldName>(field: K, value: FormState[K]) {
    setValues((v) => ({ ...v, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined, form: undefined }));
  }

  function go(next: number) {
    setIndex(next);
    setFurthest((f) => Math.max(f, next));
  }

  function advance() {
    const next = editing ? REVIEW : index + 1;
    setEditing(false);
    go(next);
  }

  function goNext() {
    const stepErrors = errorsForStep(index, values);
    if (hasErrors(stepErrors)) {
      setErrors(stepErrors);
      return;
    }
    setErrors({});
    advance();
  }

  function goBack() {
    setErrors({});
    if (editing) {
      setEditing(false);
      go(REVIEW);
      return;
    }
    go(index - 1);
  }

  function edit(target: StepId) {
    setErrors({});
    setEditing(true);
    setIndex(stepIndex(target));
  }

  function chooseType(value: BusinessType) {
    set("businessType", value);
    advance();
  }

  function chooseCountry(code: CountryCode) {
    const info = countryInfo(code);
    if (!info) return;
    if (code !== values.country) {
      setValues((v) => ({
        ...v,
        country: code,
        currency: info.currencies[0],
        secondaryCurrencies: [],
        timezone: info.timezones[0],
      }));
    }
    setErrors({});
    advance();
  }

  function chooseMainCurrency(code: CurrencyCode) {
    setValues((v) => ({
      ...v,
      currency: code,
      secondaryCurrencies: v.secondaryCurrencies.filter((c) => c !== code),
    }));
    setErrors((e) => ({ ...e, currency: undefined, form: undefined }));
  }

  function toggleSecondary(code: CurrencyCode, on: boolean) {
    setValues((v) => ({
      ...v,
      secondaryCurrencies: currenciesFor(v.country).filter((c) =>
        c === code ? on : v.secondaryCurrencies.includes(c),
      ),
    }));
    setErrors((e) => ({ ...e, secondaryCurrencies: undefined }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (index !== REVIEW) {
      goNext();
      return;
    }

    const all = validate(values);
    if (hasErrors(all)) {
      setErrors(all);
      setIndex(Math.max(0, firstStepWithError(all)));
      return;
    }

    setPending(true);
    try {
      await onSubmit?.(toValues(values));
    } catch (error) {
      const fieldErrors = toApiError(error).fieldErrors as Errors;
      const target = firstStepWithError(fieldErrors);
      if (target >= 0) {
        setErrors(fieldErrors);
        setEditing(true);
        setIndex(target);
      } else {
        setErrors({ form: messageFor(error) });
      }
    } finally {
      setPending(false);
    }
  }

  const contactEmpty =
    !values.contactEmail.trim() && !values.contactPhone.trim();

  const primaryLabel =
    index === REVIEW
      ? "Create business"
      : editing
        ? "Save and review"
        : step.id === "contact" && contactEmpty
          ? "Skip for now"
          : "Continue";

  const showPrimary =
    (step.id !== "type" || values.businessType) &&
    (step.id !== "country" || values.country);

  return (
    <div className="flex flex-col gap-8">
      <Stepper
        index={index}
        furthest={furthest}
        disabled={pending}
        onSelect={(i) => {
          setErrors({});
          setEditing(false);
          setIndex(i);
        }}
      />

      <form noValidate onSubmit={handleSubmit}>
        <div key={step.id} className={cn("flex flex-col gap-6", ENTER)}>
          <div className="flex flex-col gap-1.5">
            <p className="text-xs text-muted-foreground">
              Step {index + 1} of {STEPS.length}
            </p>
            <h2
              ref={headingRef}
              tabIndex={-1}
              className="text-lg font-medium outline-none"
            >
              {step.title}
            </h2>
            <p className="text-sm text-muted-foreground">{step.description}</p>
          </div>

          <FieldGroup>
            {step.id === "name" ? (
              <Field data-invalid={!!errors.name}>
                <FieldLabel htmlFor="business-name">Business name</FieldLabel>
                <Input
                  id="business-name"
                  autoFocus
                  autoComplete="organization"
                  placeholder="Hôtel Kivu"
                  maxLength={NAME_MAX}
                  value={values.name}
                  onChange={(e) => set("name", e.target.value)}
                  aria-invalid={!!errors.name}
                  disabled={pending}
                />
                <FieldError>{errors.name}</FieldError>
              </Field>
            ) : null}

            {step.id === "type" ? (
              <Field data-invalid={!!errors.businessType}>
                <div
                  role="radiogroup"
                  aria-label="Type of business"
                  className="grid grid-cols-2 gap-2 sm:grid-cols-4"
                >
                  {BUSINESS_TYPES.map(({ value, label }) => {
                    const Icon = TYPE_ICONS[value];
                    return (
                      <ChoiceCard
                        key={value}
                        selected={values.businessType === value}
                        invalid={!!errors.businessType}
                        disabled={pending}
                        onClick={() => chooseType(value)}
                      >
                        <Icon className="size-5" />
                        {label}
                      </ChoiceCard>
                    );
                  })}
                </div>
                <FieldError>{errors.businessType}</FieldError>
              </Field>
            ) : null}

            {step.id === "country" ? (
              <Field data-invalid={!!errors.country}>
                <FieldLabel htmlFor="business-country">Country</FieldLabel>
                <CountrySelect
                  id="business-country"
                  autoFocus
                  value={values.country}
                  onChange={chooseCountry}
                  invalid={!!errors.country}
                  disabled={pending}
                />
                <FieldError>{errors.country}</FieldError>
              </Field>
            ) : null}

            {step.id === "location" ? (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field data-invalid={!!errors.city}>
                    <FieldLabel htmlFor="business-city">City</FieldLabel>
                    <Input
                      id="business-city"
                      autoFocus
                      autoComplete="address-level2"
                      placeholder="Goma"
                      maxLength={CITY_MAX}
                      value={values.city}
                      onChange={(e) => set("city", e.target.value)}
                      aria-invalid={!!errors.city}
                      disabled={pending}
                    />
                    <FieldError>{errors.city}</FieldError>
                  </Field>

                  <Field data-invalid={!!errors.address}>
                    <FieldLabel htmlFor="business-address">
                      Address <Optional />
                    </FieldLabel>
                    <Input
                      id="business-address"
                      autoComplete="street-address"
                      placeholder="Avenue du Lac 12"
                      maxLength={ADDRESS_MAX}
                      value={values.address}
                      onChange={(e) => set("address", e.target.value)}
                      disabled={pending}
                    />
                    <FieldError>{errors.address}</FieldError>
                  </Field>
                </div>

                {country && country.timezones.length > 1 ? (
                  <Field data-invalid={!!errors.timezone}>
                    <FieldLabel htmlFor="business-timezone">
                      Time zone
                    </FieldLabel>
                    <NativeSelect
                      id="business-timezone"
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
                      {country.name} has more than one time zone. Pick the one
                      where your business is.
                    </FieldDescription>
                    <FieldError>{errors.timezone}</FieldError>
                  </Field>
                ) : values.timezone ? (
                  <p className="text-xs text-muted-foreground">
                    Time zone: {timezoneLabel(values.timezone)}
                  </p>
                ) : null}
              </>
            ) : null}

            {step.id === "contact" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={!!errors.contactEmail}>
                  <FieldLabel htmlFor="business-email">
                    Business email
                  </FieldLabel>
                  <Input
                    id="business-email"
                    type="email"
                    autoFocus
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
                  <FieldLabel htmlFor="business-phone">
                    Business phone
                  </FieldLabel>
                  <PhoneInput
                    id="business-phone"
                    value={values.contactPhone}
                    onChange={(phone) => set("contactPhone", phone)}
                    defaultCountry={values.country || undefined}
                    invalid={!!errors.contactPhone}
                    disabled={pending}
                  />
                  <FieldError>{errors.contactPhone}</FieldError>
                </Field>
              </div>
            ) : null}

            {step.id === "currency" ? (
              <>
                <Field data-invalid={!!errors.currency}>
                  <FieldLabel id="main-currency-label">
                    Main currency
                  </FieldLabel>
                  <div
                    role="radiogroup"
                    aria-labelledby="main-currency-label"
                    className="grid gap-2 sm:grid-cols-3"
                  >
                    {currencies.map((code) => (
                      <ChoiceCard
                        key={code}
                        selected={values.currency === code}
                        invalid={!!errors.currency}
                        disabled={pending}
                        onClick={() => chooseMainCurrency(code)}
                      >
                        <span className="text-base font-medium">{code}</span>
                        <span className="text-muted-foreground">
                          {CURRENCY_NAMES[code]}
                        </span>
                      </ChoiceCard>
                    ))}
                  </div>
                  <FieldError>{errors.currency}</FieldError>
                </Field>

                {currencies.length > 1 && values.currency ? (
                  <Field data-invalid={!!errors.secondaryCurrencies}>
                    <FieldLabel>
                      Also accept payments in <Optional />
                    </FieldLabel>
                    <div className="flex flex-col gap-2">
                      {currencies
                        .filter((code) => code !== values.currency)
                        .map((code) => (
                          <label
                            key={code}
                            className="flex items-center gap-2.5 border bg-background px-3 py-2.5 text-xs dark:bg-input/30"
                          >
                            <Checkbox
                              checked={values.secondaryCurrencies.includes(
                                code,
                              )}
                              onCheckedChange={(checked) =>
                                toggleSecondary(code, checked === true)
                              }
                              disabled={pending}
                            />
                            <span className="font-medium">{code}</span>
                            <span className="text-muted-foreground">
                              {CURRENCY_NAMES[code]}
                            </span>
                          </label>
                        ))}
                    </div>
                    <FieldDescription>
                      Customers can also pay in these. Prices and reports stay
                      in {values.currency}; you&apos;ll set the exchange rate
                      later. Some plans sell in one currency only.
                    </FieldDescription>
                    <FieldError>{errors.secondaryCurrencies}</FieldError>
                  </Field>
                ) : null}
              </>
            ) : null}

            {step.id === "review" ? (
              <Review values={values} disabled={pending} onEdit={edit} />
            ) : null}

            {errors.form ? <FieldError>{errors.form}</FieldError> : null}
          </FieldGroup>

          <div className="flex flex-col-reverse gap-2 border-t pt-6 sm:flex-row sm:justify-between">
            {index > 0 ? (
              <Button
                type="button"
                variant="ghost"
                onClick={goBack}
                disabled={pending}
              >
                Back
              </Button>
            ) : onCancel ? (
              <Button
                type="button"
                variant="ghost"
                onClick={onCancel}
                disabled={pending}
              >
                Cancel
              </Button>
            ) : (
              <span />
            )}

            {showPrimary ? (
              <Button type="submit" disabled={pending}>
                {pending ? <Spinner /> : null}
                {primaryLabel}
              </Button>
            ) : null}
          </div>
        </div>
      </form>
    </div>
  );
}

export function ChoiceCard({
  selected,
  invalid,
  disabled,
  onClick,
  children,
}: {
  selected: boolean;
  invalid: boolean;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex flex-col items-center gap-1.5 border bg-background px-3 py-4 text-xs transition-colors outline-none hover:border-ring/60 focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 disabled:opacity-50 dark:bg-input/30",
        selected && "border-ring bg-muted ring-1 ring-ring",
        invalid && !selected && "border-destructive/50",
      )}
    >
      {children}
    </button>
  );
}

function Stepper({
  index,
  furthest,
  disabled,
  onSelect,
}: {
  index: number;
  furthest: number;
  disabled: boolean;
  onSelect: (index: number) => void;
}) {
  return (
    <ol className="flex items-center gap-2" aria-label="Steps">
      {STEPS.map((s, i) => {
        const current = i === index;
        const done = !current && i <= furthest && i !== REVIEW;
        const reachable = !current && i <= furthest && !disabled;
        return (
          <li
            key={s.id}
            className={cn("flex items-center gap-2", i > 0 && "flex-1")}
          >
            {i > 0 ? (
              <span
                aria-hidden
                className={cn(
                  "h-px flex-1 bg-border",
                  i <= furthest && "bg-foreground/40",
                )}
              />
            ) : null}
            <button
              type="button"
              disabled={!reachable}
              onClick={() => onSelect(i)}
              aria-current={current ? "step" : undefined}
              aria-label={`Step ${i + 1}: ${s.label}`}
              className="group flex items-center gap-2 text-xs outline-none disabled:cursor-default"
            >
              <span
                className={cn(
                  "flex size-6 shrink-0 items-center justify-center border text-[11px] transition-colors group-focus-visible:ring-1 group-focus-visible:ring-ring",
                  current && "border-foreground bg-foreground text-background",
                  done && "border-foreground/40",
                  !current && !done && "text-muted-foreground",
                )}
              >
                {done ? <CheckIcon className="size-3.5" /> : i + 1}
              </span>
              <span
                className={cn(
                  current ? "hidden font-medium sm:inline" : "hidden lg:inline",
                  !current && "text-muted-foreground",
                  reachable && "group-hover:text-foreground",
                )}
              >
                {s.label}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function Review({
  values,
  disabled,
  onEdit,
}: {
  values: FormState;
  disabled: boolean;
  onEdit: (step: StepId) => void;
}) {
  const country = countryInfo(values.country);
  const type = BUSINESS_TYPES.find((t) => t.value === values.businessType);
  const TypeIcon = values.businessType ? TYPE_ICONS[values.businessType] : null;
  const section = { disabled, onEdit };

  return (
    <div className="flex flex-col divide-y border">
      <ReviewSection title="Name" step="name" {...section}>
        <ReviewRow label="Business name" value={values.name.trim()} />
      </ReviewSection>

      <ReviewSection title="Type" step="type" {...section}>
        <ReviewRow
          label="Type of business"
          value={
            type ? (
              <span className="inline-flex items-center gap-1.5">
                {TypeIcon ? <TypeIcon className="size-3.5" /> : null}
                {type.label}
              </span>
            ) : null
          }
        />
      </ReviewSection>

      <ReviewSection title="Country" step="country" {...section}>
        <ReviewRow
          label="Country"
          value={
            country ? (
              <span className="inline-flex items-center gap-1.5">
                <CountryFlag code={country.code} size={14} />
                {country.name}
              </span>
            ) : null
          }
        />
      </ReviewSection>

      <ReviewSection title="Location" step="location" {...section}>
        <ReviewRow label="City" value={values.city.trim()} />
        <ReviewRow label="Address" value={values.address.trim()} />
        <ReviewRow
          label="Time zone"
          value={values.timezone ? timezoneLabel(values.timezone) : null}
        />
      </ReviewSection>

      <ReviewSection title="Contact" step="contact" {...section}>
        <ReviewRow label="Email" value={values.contactEmail.trim()} />
        <ReviewRow label="Phone" value={values.contactPhone.trim()} />
      </ReviewSection>

      <ReviewSection title="Currency" step="currency" {...section}>
        <ReviewRow
          label="Main currency"
          value={
            values.currency
              ? `${CURRENCY_NAMES[values.currency]} (${values.currency})`
              : null
          }
        />
        <ReviewRow
          label="Also accepts"
          value={values.secondaryCurrencies.join(", ")}
        />
      </ReviewSection>

      <p className="bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
        The country and main currency can&apos;t be changed after you create the
        business.
      </p>
    </div>
  );
}

function ReviewSection({
  title,
  step,
  disabled,
  onEdit,
  children,
}: {
  title: string;
  step: StepId;
  disabled: boolean;
  onEdit: (step: StepId) => void;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2 px-4 py-3">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-medium">{title}</h3>
        <Button
          type="button"
          variant="link"
          size="sm"
          className="h-auto px-0"
          onClick={() => onEdit(step)}
          disabled={disabled}
        >
          Edit
        </Button>
      </div>
      <dl className="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-1.5 text-xs">
        {children}
      </dl>
    </section>
  );
}

function ReviewRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn(!value && "text-muted-foreground")}>
        {value || "Not added"}
      </dd>
    </>
  );
}

function Optional() {
  return <span className="font-normal text-muted-foreground">(optional)</span>;
}
