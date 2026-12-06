const CURRENCY_DECIMALS = Object.freeze({
  USD: 2,
  CDF: 2,
  XOF: 0,
  XAF: 0,
  GHS: 2,
  KES: 2,
  LSL: 2,
  ZAR: 2,
  LRD: 2,
  MWK: 2,
  MZN: 2,
  NGN: 2,
  RWF: 0,
  SLE: 2,
  SSP: 2,
  TZS: 2,
  UGX: 0,
  ZMW: 2,
  ZWG: 2,
});
const CURRENCIES = Object.freeze(Object.keys(CURRENCY_DECIMALS));

const COUNTRY_INFO = Object.freeze({
  BJ: { currencies: ["XOF"], timezones: ["Africa/Porto-Novo"] },
  BF: { currencies: ["XOF"], timezones: ["Africa/Ouagadougou"] },
  CM: { currencies: ["XAF"], timezones: ["Africa/Douala"] },
  CG: { currencies: ["XAF"], timezones: ["Africa/Brazzaville"] },
  CD: {
    currencies: ["CDF"],
    timezones: ["Africa/Kinshasa", "Africa/Lubumbashi"],
  },
  GA: { currencies: ["XAF"], timezones: ["Africa/Libreville"] },
  GH: { currencies: ["GHS"], timezones: ["Africa/Accra"] },
  CI: { currencies: ["XOF"], timezones: ["Africa/Abidjan"] },
  KE: { currencies: ["KES"], timezones: ["Africa/Nairobi"] },
  LS: { currencies: ["LSL", "ZAR"], timezones: ["Africa/Maseru"] },
  LR: { currencies: ["LRD"], timezones: ["Africa/Monrovia"] },
  MW: { currencies: ["MWK"], timezones: ["Africa/Blantyre"] },
  ML: { currencies: ["XOF"], timezones: ["Africa/Bamako"] },
  MZ: { currencies: ["MZN"], timezones: ["Africa/Maputo"] },
  NG: { currencies: ["NGN"], timezones: ["Africa/Lagos"] },
  RW: { currencies: ["RWF"], timezones: ["Africa/Kigali"] },
  SN: { currencies: ["XOF"], timezones: ["Africa/Dakar"] },
  SL: { currencies: ["SLE"], timezones: ["Africa/Freetown"] },
  SS: { currencies: ["SSP"], timezones: ["Africa/Juba"] },
  TZ: { currencies: ["TZS"], timezones: ["Africa/Dar_es_Salaam"] },
  UG: { currencies: ["UGX"], timezones: ["Africa/Kampala"] },
  ZM: { currencies: ["ZMW"], timezones: ["Africa/Lusaka"] },
  ZW: { currencies: ["ZWG"], timezones: ["Africa/Harare"] },
});
const COUNTRIES = Object.freeze(Object.keys(COUNTRY_INFO));

// ISO 3166-1 alpha-3 codes, which pawaPay uses ("COD" for DR Congo).
const ISO3 = Object.freeze({
  BJ: "BEN",
  BF: "BFA",
  CM: "CMR",
  CG: "COG",
  CD: "COD",
  GA: "GAB",
  GH: "GHA",
  CI: "CIV",
  KE: "KEN",
  LS: "LSO",
  LR: "LBR",
  MW: "MWI",
  ML: "MLI",
  MZ: "MOZ",
  NG: "NGA",
  RW: "RWA",
  SN: "SEN",
  SL: "SLE",
  SS: "SSD",
  TZ: "TZA",
  UG: "UGA",
  ZM: "ZMB",
  ZW: "ZWE",
});

const currenciesFor = (country) => [
  ...(COUNTRY_INFO[country]?.currencies ?? []),
  "USD",
];
const timezonesFor = (country) => COUNTRY_INFO[country]?.timezones ?? [];

module.exports = {
  CURRENCY_DECIMALS,
  CURRENCIES,
  COUNTRY_INFO,
  COUNTRIES,
  ISO3,
  currenciesFor,
  timezonesFor,
};
