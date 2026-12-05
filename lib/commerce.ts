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

export const VARIANT_CATEGORIES = ["CLOTHING", "FOOTWEAR", "WATCHES", "ACCESSORIES"] as const;

export function supportsVariants(category: unknown) {
  return VARIANT_CATEGORIES.includes(
    String(category ?? "").toUpperCase() as (typeof VARIANT_CATEGORIES)[number]
  );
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
