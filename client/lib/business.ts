export type BusinessType =
  | "RESTAURANT"
  | "HOTEL"
  | "BAR"
  | "SHOP"
  | "SUPERMARKET"
  | "PHARMACY"
  | "SALON"
  | "OTHER";

export type CountryCode =
  | "BJ"
  | "BF"
  | "CM"
  | "CG"
  | "CD"
  | "GA"
  | "GH"
  | "CI"
  | "KE"
  | "LS"
  | "LR"
  | "MW"
  | "ML"
  | "MZ"
  | "NG"
  | "RW"
  | "SN"
  | "SL"
  | "SS"
  | "TZ"
  | "UG"
  | "ZM"
  | "ZW";

export type CurrencyCode =
  | "USD"
  | "CDF"
  | "XOF"
  | "XAF"
  | "GHS"
  | "KES"
  | "LSL"
  | "ZAR"
  | "LRD"
  | "MWK"
  | "MZN"
  | "NGN"
  | "RWF"
  | "SLE"
  | "SSP"
  | "TZS"
  | "UGX"
  | "ZMW"
  | "ZWG";

export type CreateBusinessValues = {
  name: string;
  businessType: BusinessType;
  country: CountryCode;
  city: string;
  address?: string;
  currency: CurrencyCode;
  timezone: string;
  contactEmail?: string;
  contactPhone?: string;
  planKey?: string;
  secondaryCurrencies?: CurrencyCode[];
};

export const BUSINESS_TYPES: readonly { value: BusinessType; label: string }[] =
  [
    { value: "RESTAURANT", label: "Restaurant" },
    { value: "HOTEL", label: "Hotel" },
    { value: "BAR", label: "Bar" },
    { value: "SHOP", label: "Shop" },
    { value: "SUPERMARKET", label: "Supermarket" },
    { value: "PHARMACY", label: "Pharmacy" },
    { value: "SALON", label: "Salon" },
    { value: "OTHER", label: "Other" },
  ];

export type CountryInfo = {
  code: CountryCode;
  name: string;
  dialCode: string;
  currencies: readonly CurrencyCode[];
  timezones: readonly string[];
};

export const COUNTRIES: readonly CountryInfo[] = [
  {
    code: "BJ",
    name: "Benin",
    dialCode: "+229",
    currencies: ["XOF"],
    timezones: ["Africa/Porto-Novo"],
  },
  {
    code: "BF",
    name: "Burkina Faso",
    dialCode: "+226",
    currencies: ["XOF"],
    timezones: ["Africa/Ouagadougou"],
  },
  {
    code: "CM",
    name: "Cameroon",
    dialCode: "+237",
    currencies: ["XAF"],
    timezones: ["Africa/Douala"],
  },
  {
    code: "CG",
    name: "Congo-Brazzaville",
    dialCode: "+242",
    currencies: ["XAF"],
    timezones: ["Africa/Brazzaville"],
  },
  {
    code: "CD",
    name: "DRC",
    dialCode: "+243",
    currencies: ["CDF"],
    timezones: ["Africa/Kinshasa", "Africa/Lubumbashi"],
  },
  {
    code: "GA",
    name: "Gabon",
    dialCode: "+241",
    currencies: ["XAF"],
    timezones: ["Africa/Libreville"],
  },
  {
    code: "GH",
    name: "Ghana",
    dialCode: "+233",
    currencies: ["GHS"],
    timezones: ["Africa/Accra"],
  },
  {
    code: "CI",
    name: "Ivory Coast",
    dialCode: "+225",
    currencies: ["XOF"],
    timezones: ["Africa/Abidjan"],
  },
  {
    code: "KE",
    name: "Kenya",
    dialCode: "+254",
    currencies: ["KES"],
    timezones: ["Africa/Nairobi"],
  },
  {
    code: "LS",
    name: "Lesotho",
    dialCode: "+266",
    currencies: ["LSL", "ZAR"],
    timezones: ["Africa/Maseru"],
  },
  {
    code: "LR",
    name: "Liberia",
    dialCode: "+231",
    currencies: ["LRD"],
    timezones: ["Africa/Monrovia"],
  },
  {
    code: "MW",
    name: "Malawi",
    dialCode: "+265",
    currencies: ["MWK"],
    timezones: ["Africa/Blantyre"],
  },
  {
    code: "ML",
    name: "Mali",
    dialCode: "+223",
    currencies: ["XOF"],
    timezones: ["Africa/Bamako"],
  },
  {
    code: "MZ",
    name: "Mozambique",
    dialCode: "+258",
    currencies: ["MZN"],
    timezones: ["Africa/Maputo"],
  },
  {
    code: "NG",
    name: "Nigeria",
    dialCode: "+234",
    currencies: ["NGN"],
    timezones: ["Africa/Lagos"],
  },
  {
    code: "RW",
    name: "Rwanda",
    dialCode: "+250",
    currencies: ["RWF"],
    timezones: ["Africa/Kigali"],
  },
  {
    code: "SN",
    name: "Senegal",
    dialCode: "+221",
    currencies: ["XOF"],
    timezones: ["Africa/Dakar"],
  },
  {
    code: "SL",
    name: "Sierra Leone",
    dialCode: "+232",
    currencies: ["SLE"],
    timezones: ["Africa/Freetown"],
  },
  {
    code: "SS",
    name: "South Sudan",
    dialCode: "+211",
    currencies: ["SSP"],
    timezones: ["Africa/Juba"],
  },
  {
    code: "TZ",
    name: "Tanzania",
    dialCode: "+255",
    currencies: ["TZS"],
    timezones: ["Africa/Dar_es_Salaam"],
  },
  {
    code: "UG",
    name: "Uganda",
    dialCode: "+256",
    currencies: ["UGX"],
    timezones: ["Africa/Kampala"],
  },
  {
    code: "ZM",
    name: "Zambia",
    dialCode: "+260",
    currencies: ["ZMW"],
    timezones: ["Africa/Lusaka"],
  },
  {
    code: "ZW",
    name: "Zimbabwe",
    dialCode: "+263",
    currencies: ["ZWG"],
    timezones: ["Africa/Harare"],
  },
];

export const CURRENCY_NAMES: Record<CurrencyCode, string> = {
  USD: "US dollar",
  CDF: "Congolese franc",
  XOF: "West African CFA franc",
  XAF: "Central African CFA franc",
  GHS: "Ghanaian cedi",
  KES: "Kenyan shilling",
  LSL: "Lesotho loti",
  ZAR: "South African rand",
  LRD: "Liberian dollar",
  MWK: "Malawian kwacha",
  MZN: "Mozambican metical",
  NGN: "Nigerian naira",
  RWF: "Rwandan franc",
  SLE: "Sierra Leonean leone",
  SSP: "South Sudanese pound",
  TZS: "Tanzanian shilling",
  UGX: "Ugandan shilling",
  ZMW: "Zambian kwacha",
  ZWG: "Zimbabwe Gold",
};

export function countryInfo(code: string): CountryInfo | undefined {
  return COUNTRIES.find((c) => c.code === code);
}

export function currenciesFor(code: string): CurrencyCode[] {
  const info = countryInfo(code);
  return info ? [...info.currencies, "USD"] : [];
}

export function timezoneLabel(timeZone: string): string {
  const city = (timeZone.split("/").pop() ?? timeZone).replaceAll("_", " ");
  try {
    const offset = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "shortOffset",
    })
      .formatToParts(new Date())
      .find((part) => part.type === "timeZoneName")?.value;
    return offset ? `${city} (${offset})` : city;
  } catch {
    return city;
  }
}

export const COUNTRY_ALIASES: Partial<Record<CountryCode, readonly string[]>> =
  {
    CD: ["Congo Kinshasa", "Democratic Republic of the Congo", "RDC", "Zaire"],
    CG: ["Congo", "Republic of the Congo", "Congo Brazzaville"],
    CI: ["Côte d'Ivoire", "Cote d'Ivoire"],
    SS: ["Sudan"],
    TZ: ["Zanzibar"],
  };
