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
