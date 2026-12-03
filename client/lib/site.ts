export const site = {
  name: "MarketFlow",
  url: "https://marketflows.com",
  title: "MarketFlow: POS for restaurants, shops and hotels",
  tagline: "Your business, flowing smoothly.",
  description:
    "Point of sale for restaurants, shops, hotels and more. Sell, track stock, manage staff and take cash, mobile money or bank payments, even offline.",
  keywords: [
    "MarketFlow",
    "point of sale",
    "POS software",
    "POS system",
    "restaurant POS",
    "retail POS",
    "hotel POS",
    "bar POS",
    "pharmacy POS",
    "salon POS",
    "mobile money POS",
    "offline POS",
    "inventory management",
    "stock management",
    "cash register software",
    "Windows POS",
  ],
  locale: "en_US",
  // Bump when public page content changes; the sitemap uses it.
  lastModified: "2026-12-03",
} as const;

export function absoluteUrl(path = "/"): string {
  return new URL(path, site.url).toString();
}
