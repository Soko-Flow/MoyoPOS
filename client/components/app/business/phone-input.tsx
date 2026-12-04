"use client";

import { useRef, useState } from "react";
import { ChevronDownIcon } from "lucide-react";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { COUNTRIES, countryInfo } from "@/lib/business";
import type { CountryCode, CountryInfo } from "@/lib/business";
import { CountryCommand, CountryFlag } from "./country-select";

const FALLBACK = COUNTRIES.find((c) => c.code === "CD") ?? COUNTRIES[0];

function splitPhone(value: string): {
  country?: CountryInfo;
  national: string;
} {
  const text = value.trim();
  const compact = text.replace(/[\s().-]/g, "");
  const country = COUNTRIES.find((c) => compact.startsWith(c.dialCode));
  if (!country) return { national: text.replace(/^\+/, "") };
  const national = text.startsWith(country.dialCode)
    ? text.slice(country.dialCode.length).trim()
    : compact.slice(country.dialCode.length);
  return { country, national };
}

const withoutTrunkZero = (national: string) =>
  national.trim().replace(/^0+\s*/, "");

export function PhoneInput({
  id,
  value,
  onChange,
  defaultCountry,
  disabled = false,
  invalid = false,
  autoFocus = false,
  placeholder = "812 345 678",
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  defaultCountry?: CountryCode;
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
}) {
  const [initial] = useState(() => splitPhone(value));
  const [picked, setPicked] = useState<CountryCode | undefined>(
    initial.country?.code,
  );
  const [national, setNational] = useState(initial.national);
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const country =
    countryInfo(picked ?? "") ?? countryInfo(defaultCountry ?? "") ?? FALLBACK;

  function emit(target: CountryInfo, text: string) {
    const rest = withoutTrunkZero(text);
    onChange(/\d/.test(rest) ? `${target.dialCode} ${rest}` : "");
  }

  function onNationalChange(raw: string) {
    const text = raw.replace(/[^\d\s()+-]/g, "");

    if (text.trim().startsWith("+")) {
      const parsed = splitPhone(text);
      if (parsed.country) {
        setPicked(parsed.country.code);
        setNational(parsed.national);
        emit(parsed.country, parsed.national);
        return;
      }
    }

    const clean = text.replace(/\+/g, "");
    setNational(clean);
    emit(country, clean);
  }

  function onPick(code: CountryCode) {
    const next = countryInfo(code) ?? FALLBACK;
    setPicked(code);
    setOpen(false);
    emit(next, national);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  return (
    <InputGroup data-disabled={disabled}>
      <InputGroupAddon align="inline-start">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <InputGroupButton
                disabled={disabled}
                aria-label={`Country code: ${country.name} (${country.dialCode})`}
                aria-expanded={open}
                className="gap-1.5"
              />
            }
          >
            <CountryFlag code={country.code} />
            <span className="tabular-nums">{country.dialCode}</span>
            <ChevronDownIcon className="size-3.5 opacity-50" />
          </PopoverTrigger>
          <PopoverContent align="start" className="w-72 gap-0 p-0">
            <CountryCommand value={country.code} onSelect={onPick} />
          </PopoverContent>
        </Popover>
      </InputGroupAddon>

      <InputGroupInput
        ref={inputRef}
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        autoFocus={autoFocus}
        placeholder={placeholder}
        maxLength={20}
        value={national}
        onChange={(e) => onNationalChange(e.target.value)}
        aria-invalid={invalid}
        disabled={disabled}
      />
    </InputGroup>
  );
}
