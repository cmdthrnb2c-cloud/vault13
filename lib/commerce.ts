export type Availability = "IN_STOCK" | "PREORDER";

export function normalizeAvailability(value: unknown): Availability {
  return typeof value === "string" &&
    /pre.?order|захиал|урьдчилсан/i.test(value)
    ? "PREORDER"
    : "IN_STOCK";
}

export function parsePrice(value: unknown) {
  const price = typeof value === "number"
    ? value
    : Number(String(value ?? "").replace(/[^\d.]/g, ""));

  return Number.isSafeInteger(price) && price > 0 ? price : null;
}

export const PREORDER_ARRIVAL_DAYS = "6–9 хоног";

export const VARIANT_CATEGORIES = ["CLOTHING", "FOOTWEAR", "WATCHES", "ACCESSORIES", "JACKETS"] as const;

export const SHOP_CATEGORIES = [
  { value: "WATCHES", label: "Цаг" },
  { value: "CLOTHING", label: "Хувцас" },
  { value: "FOOTWEAR", label: "Гутал" },
  { value: "JACKETS", label: "Хүрэм" },
  { value: "ACCESSORIES", label: "Аксессуар" },
] as const;

export function supportsVariants(category: unknown) {
  return VARIANT_CATEGORIES.includes(
    String(category ?? "").toUpperCase() as (typeof VARIANT_CATEGORIES)[number]
  );
}

export type ListingStatus = "available" | "sold_out";

export function normalizeListingStatus(value: unknown): ListingStatus {
  return value === "sold_out" ? "sold_out" : "available";
}

export function listedSoldOut(product: { listing_status?: string | null; stock?: number }) {
  return product.listing_status === "sold_out";
}

export function categoryFitsStore(category: string, store: "watches" | "culture") {
  const value = category.toUpperCase();
  if (value === "ACCESSORIES") return true;
  if (store === "watches") return value === "WATCHES";
  return value !== "WATCHES";
}

export function formatMnt(value: unknown) {
  const amount = typeof value === "number"
    ? value
    : Number(String(value ?? "").replace(/[^\d.-]/g, ""));

  if (!Number.isFinite(amount)) return "—";

  const formatted = new Intl.NumberFormat("mn-MN", {
    maximumFractionDigits: 0,
  }).format(Math.round(amount));

  return `${formatted}₮`;
}

export function ulaanbaatarDate(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ulaanbaatar",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export const PREORDER_ORDER_STATUSES = [
  "Төлбөр хүлээгдэж байна",
  "Төлбөр баталгаажсан",
  "Нийлүүлэгчээс захиалсан",
  "Замд явж байна",
  "Монголд ирсэн",
  "Хүргэгдсэн",
  "Цуцлагдсан",
] as const;
