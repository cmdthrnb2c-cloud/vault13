import { readFileSync } from "node:fs";
import path from "node:path";

export const WATCH_BRANDS = ["rolex", "omega", "tissot", "tomi", "casio", "boss"] as const;

export type WatchBrand = (typeof WATCH_BRANDS)[number];

export type WatchRefPhoto = {
  file: string;
  modelIds: string[];
  note: string;
};

// One or more customer-style photos per in-stock model. Files live in public/watch-refs.
export const WATCH_REFS: WatchRefPhoto[] = [
  {
    file: "rolex-submariner-black.jpg",
    modelIds: ["rolex-submariner-black"],
    note: "Rolex Submariner Black in a green box. Black dial, black bezel, Oyster bracelet. The box is green; the dial is not.",
  },
  {
    file: "rolex-submariner-green.jpg",
    modelIds: ["rolex-submariner-green"],
    note: "Rolex Submariner Green (Starbucks). Green dial and green bezel, Oyster bracelet.",
  },
  {
    file: "rolex-gmt-master-ii-pepsi.jpg",
    modelIds: ["rolex-gmt-pepsi"],
    note: "Rolex GMT-Master II Pepsi. Black dial, red and blue 24-hour bezel.",
  },
  {
    file: "rolex-datejust-blue.jpg",
    modelIds: ["rolex-datejust-blue"],
    note: "Rolex Datejust Blue. Blue dial, fluted bezel, Jubilee bracelet.",
  },
  {
    file: "rolex-datejust-gold.jpg",
    modelIds: ["rolex-datejust-gold"],
    note: "Rolex Datejust, also called Rolex Gold. Gold or two-tone, fluted bezel, Jubilee bracelet.",
  },
  {
    file: "omega-seamaster-black.jpg",
    modelIds: ["omega-seamaster-300-black"],
    note: "Omega Seamaster Diver 300M, black dial and black dive bezel.",
  },
  {
    file: "tissot-prx-blue.jpg",
    modelIds: ["tissot-prx-blue"],
    note: "Tissot PRX Powermatic 80 Blue. Integrated bracelet, blue waffle dial.",
  },
  {
    file: "tissot-prx-black.jpg",
    modelIds: ["tissot-prx-black"],
    note: "Tissot PRX Powermatic 80 Black. Integrated bracelet, black waffle dial.",
  },
  {
    file: "tissot-prx-light-blue.jpg",
    modelIds: ["tissot-prx-ice"],
    note: "Tissot PRX Powermatic 80 Ice Blue. Integrated bracelet, light blue waffle dial.",
  },
  {
    file: "tissot-prx-black-blue-dial.jpg",
    modelIds: ["tissot-prx-black", "tissot-prx-blue"],
    note: "Two Tissot PRX watches. The left dial is black (tissot-prx-black). The right dial is blue (tissot-prx-blue).",
  },
  {
    file: "tomi-silver-white-dial.jpg",
    modelIds: ["tomi-silver-white"],
    note: "TOMI quartz, silver or white dial. The dial says TOMI.",
  },
  {
    file: "tomi-orange-dial.jpg",
    modelIds: ["tomi-orange"],
    note: "TOMI quartz, orange dial. The dial says TOMI.",
  },
  {
    file: "tomi-blue-dial.jpg",
    modelIds: ["tomi-blue"],
    note: "TOMI quartz, blue dial. The dial says TOMI.",
  },
  {
    file: "tomi-silver-dial.jpg",
    modelIds: ["tomi-silver"],
    note: "TOMI quartz, silver dial. The dial says TOMI.",
  },
  {
    file: "tomi-grey-dial-decorative-bezel.jpg",
    modelIds: ["tomi-grey-bezel"],
    note: "TOMI quartz, grey dial and a decorative bezel. The dial says TOMI.",
  },
  {
    file: "tomi-black-dial-roman-markers.jpg",
    modelIds: ["tomi-black-roman"],
    note: "TOMI quartz, black dial with Roman markers. The dial says TOMI.",
  },
  {
    file: "casio-mtp-e735g-green-dial-black.jpg",
    modelIds: ["casio-mtp-e735-green"],
    note: "Casio MTP-E735, including MTP-E735G. Green dial, black octagonal case, horizontally striped dial.",
  },
  {
    file: "casio-mtp-e735g-silver-dial-steel.jpg",
    modelIds: ["casio-mtp-e735-silver"],
    note: "Casio MTP-E735, including MTP-E735G. Silver or white striped dial, steel octagonal case.",
  },
  {
    file: "casio-mtp-e735-teal-dial-steel.jpg",
    modelIds: ["casio-mtp-e735-teal"],
    note: "Casio MTP-E735. Teal or mint striped dial, steel octagonal case.",
  },
  {
    file: "casio-mtp-e735-black-dial-steel.jpg",
    modelIds: ["casio-mtp-e735-black"],
    note: "Casio MTP-E735. Black striped dial, steel octagonal case.",
  },
  {
    file: "boss-black-gunmetal.jpg",
    modelIds: ["boss-black-gunmetal"],
    note: "Boss chronograph. Black dial, three subdials, gunmetal bracelet.",
  },
  {
    file: "boss-black-dial-silver.jpg",
    modelIds: ["boss-black-steel"],
    note: "Boss chronograph. Black dial, three subdials, steel or silver bracelet.",
  },
  {
    file: "boss-blue-dial-silver.jpg",
    modelIds: ["boss-blue-steel"],
    note: "Boss chronograph. Blue dial, three subdials, steel or silver bracelet.",
  },
];

export function watchBrandOf(modelId: string): WatchBrand | null {
  const brand = modelId.split("-")[0];
  return WATCH_BRANDS.find((item) => item === brand) ?? null;
}

export function refsForBrand(brand: string) {
  return WATCH_REFS.filter((ref) => ref.modelIds.some((id) => watchBrandOf(id) === brand));
}

export function watchRefBaseUrl() {
  return (process.env.WATCH_REF_BASE_URL
    || process.env.VAULT13_SITE_URL
    || process.env.NEXT_PUBLIC_SITE_URL
    || "")
    .trim()
    .replace(/\/$/, "");
}

// Public https URL when a site origin is configured. Otherwise a base64 data URL
// read from public/watch-refs, which xAI can use without downloading the file.
export function watchRefImageUrl(file: string) {
  const known = WATCH_REFS.find((ref) => ref.file === file);
  if (!known) return null;
  const base = watchRefBaseUrl();
  if (/^https:\/\//i.test(base)) return `${base}/watch-refs/${known.file}`;
  try {
    const bytes = readFileSync(path.join(process.cwd(), "public", "watch-refs", known.file));
    return `data:image/jpeg;base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}
