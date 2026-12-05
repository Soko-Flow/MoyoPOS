import { absoluteUrl, site } from "./site";

export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, "\\u003c"),
      }}
    />
  );
}

const organizationId = `${site.url}/#organization`;

export const siteGraph = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": organizationId,
      name: site.name,
      url: absoluteUrl("/"),
      logo: absoluteUrl("/icons/icon-512.png"),
    },
    {
      "@type": "WebSite",
      "@id": `${site.url}/#website`,
      name: site.name,
      url: absoluteUrl("/"),
      inLanguage: "en",
      publisher: { "@id": organizationId },
    },
  ],
};

export const softwareApplication = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: site.name,
  description: site.description,
  url: absoluteUrl("/"),
  image: absoluteUrl("/icons/icon-512.png"),
  applicationCategory: "BusinessApplication",
  operatingSystem: "Windows 10, Windows 11",
  publisher: { "@id": organizationId },
};
