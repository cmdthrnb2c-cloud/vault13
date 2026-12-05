import { ulaanbaatarDate } from "@/lib/commerce";

export type SalesLine = {
  name?: string;
  price?: number | string;
  quantity?: number | string;
  variant_color?: string | null;
  variant_size?: string | null;
};

export type SalesOrder = {
  id?: number;
  payment_status?: string | null;
  order_status?: string | null;
  total?: number | string | null;
  items?: SalesLine[] | null;
  paid_at?: string | null;
  created_at?: string | null;
};

export type TopProduct = {
  name: string;
  variantColor: string | null;
  variantSize: string | null;
  units: number;
  revenue: number;
};

export type DailySales = {
  date: string;
  currency: "MNT";
  timezone: "Asia/Ulaanbaatar";
  revenue: number;
  orders: number;
  units: number;
  topProducts: TopProduct[];
};

function orderInstant(order: SalesOrder) {
  const stamp = order.paid_at || order.created_at;
  if (!stamp) return null;
  const date = new Date(stamp);
  return Number.isFinite(date.getTime()) ? date : null;
}

export function summarizeDailySales(orders: SalesOrder[], day = ulaanbaatarDate()): DailySales {
  const totals = new Map<string, TopProduct>();
  let revenue = 0;
  let units = 0;
  let count = 0;

  for (const order of orders) {
    if (order.payment_status !== "PAID") continue;
    if (order.order_status === "Цуцлагдсан") continue;
    const instant = orderInstant(order);
    if (!instant || ulaanbaatarDate(instant) !== day) continue;

    const total = Number(order.total ?? 0);
    if (Number.isFinite(total)) revenue += total;
    count += 1;

    for (const item of order.items ?? []) {
      const quantity = Number(item.quantity ?? 1);
      const price = Number(item.price ?? 0);
      const safeQuantity = Number.isFinite(quantity) ? quantity : 0;
      const safePrice = Number.isFinite(price) ? price : 0;
      units += safeQuantity;

      const name = item.name?.trim() || "Нэргүй бараа";
      const variantColor = item.variant_color?.trim() || null;
      const variantSize = item.variant_size?.trim() || null;
      const key = `${name}|${variantColor ?? ""}|${variantSize ?? ""}`;
      const current = totals.get(key) ?? {
        name,
        variantColor,
        variantSize,
        units: 0,
        revenue: 0,
      };
      current.units += safeQuantity;
      current.revenue += safePrice * safeQuantity;
      totals.set(key, current);
    }
  }

  return {
    date: day,
    currency: "MNT",
    timezone: "Asia/Ulaanbaatar",
    revenue,
    orders: count,
    units,
    topProducts: [...totals.values()]
      .sort((a, b) => b.units - a.units || b.revenue - a.revenue)
      .slice(0, 8),
  };
}
