"use client";

import { useState } from "react";
import Image from "next/image";
import { ChevronDownIcon, GlobeIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { COUNTRIES, COUNTRY_ALIASES, countryInfo } from "@/lib/business";
import type { CountryCode } from "@/lib/business";
import { cn } from "@/lib/utils";

export function CountryFlag({
  code,
  size = 16,
  className,
}: {
  code: CountryCode;
  size?: number;
  className?: string;
}) {
  return (
    <Image
      src={`/flags/${code.toLowerCase()}.svg`}
      alt=""
      aria-hidden
      width={size}
      height={size}
      className={cn("shrink-0 rounded-full", className)}
    />
  );
}

export function CountryCommand({
  value,
  onSelect,
}: {
  value?: CountryCode | "";
  onSelect: (code: CountryCode) => void;
}) {
  return (
    <Command>
      <CommandInput placeholder="Search country…" />
      <CommandList>
        <CommandEmpty>No country found.</CommandEmpty>
        <CommandGroup>
          {COUNTRIES.map((country) => (
            <CommandItem
              key={country.code}
              value={country.code}
              keywords={[
                country.name,
                country.dialCode,
                ...(COUNTRY_ALIASES[country.code] ?? []),
              ]}
              data-checked={country.code === value}
              onSelect={() => onSelect(country.code)}
            >
              <CountryFlag code={country.code} size={20} />
              <span className="flex-1 truncate">{country.name}</span>
              <span className="text-muted-foreground tabular-nums">
                {country.dialCode}
              </span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}

export function CountrySelect({
  id,
  value,
  onChange,
  disabled = false,
  invalid = false,
  autoFocus = false,
  placeholder = "Choose a country",
  className,
}: {
  id?: string;
  value: CountryCode | "";
  onChange: (code: CountryCode) => void;
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = countryInfo(value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-invalid={invalid}
            autoFocus={autoFocus}
            disabled={disabled}
            className={cn(
              "w-full justify-between font-normal",
              !selected && "text-muted-foreground",
              className,
            )}
          />
        }
      >
        <span className="flex min-w-0 items-center gap-2">
          {selected ? (
            <>
              <CountryFlag code={selected.code} />
              <span className="truncate">{selected.name}</span>
            </>
          ) : (
            <>
              <GlobeIcon className="size-4" />
              <span className="truncate">{placeholder}</span>
            </>
          )}
        </span>
        <ChevronDownIcon className="size-4 opacity-50" />
      </PopoverTrigger>

      <PopoverContent align="start" className="w-(--anchor-width) gap-0 p-0">
        <CountryCommand
          value={value}
          onSelect={(code) => {
            onChange(code);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
