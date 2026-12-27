import type { Metadata } from "next";

export const SITE_NAME = "VAULT 13 Watches";
export const SITE_URL = "https://vault13-six.vercel.app";
export const WATCHES_URL = `${SITE_URL}/watches`;

export const ROOT_DESCRIPTION =
  "VAULT 13 — цаг, хувцас болон өдөр тутмын хэрэглээний бүтээгдэхүүнийг нэг дороос.";

export const WATCHES_DESCRIPTION =
  "VAULT 13 Watches. Сонгогдсон цагнууд — Rolex, Omega, Tissot, Casio, BOSS, TOMI. Хотын А бүсэд хүргэлт үнэгүй, А бүсээс гадуур 8,000₮.";

export const rootMetadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SITE_NAME,
    template: "%s | VAULT 13",
  },
  description: ROOT_DESCRIPTION,
  applicationName: SITE_NAME,
  openGraph: {
    title: SITE_NAME,
    description: ROOT_DESCRIPTION,
    url: SITE_URL,
    siteName: SITE_NAME,
    type: "website",
    locale: "mn_MN",
  },
  twitter: {
    card: "summary",
    title: SITE_NAME,
    description: ROOT_DESCRIPTION,
  },
};

export const watchesMetadata: Metadata = {
  title: { absolute: SITE_NAME },
  description: WATCHES_DESCRIPTION,
  openGraph: {
    title: SITE_NAME,
    description: WATCHES_DESCRIPTION,
    url: WATCHES_URL,
    siteName: SITE_NAME,
    type: "website",
    locale: "mn_MN",
    images: [
      {
        url: "/products/ROLEX-GMT-PEPSI.jpg",
        alt: "ROLEX GMT-MASTER II PEPSI",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_NAME,
    description: WATCHES_DESCRIPTION,
    images: ["/products/ROLEX-GMT-PEPSI.jpg"],
  },
};
