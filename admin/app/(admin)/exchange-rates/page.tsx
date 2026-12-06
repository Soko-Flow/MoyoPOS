import type { Metadata } from "next";
import { ExchangeRates } from "@/components/pages/exchange-rates";

export const metadata: Metadata = { title: "Exchange rates" };

export default function Page() {
  return <ExchangeRates />;
}
