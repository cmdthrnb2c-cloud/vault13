import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

type OrderItem = {
  id?: unknown;
  product_id?: unknown;
  name?: unknown;
  quantity?: unknown;
};

function quantityOf(item: OrderItem) {
  const quantity = Number(item.quantity ?? 1);
  return Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
}

export async function GET() {
  try {
    const supabase = createSupabaseAdminClient();
    const [{ data: orders, error: ordersError }, { data: products, error: productsError }] = await Promise.all([
      supabase.from("orders").select("items, order_status"),
      supabase.from("products").select("id, name, hidden"),
    ]);

    if (ordersError) throw ordersError;
    if (productsError) throw productsError;

    const knownIds = new Set<number>();
    const byName = new Map<string, number>();
    for (const product of products ?? []) {
      if (product.hidden) continue;
      knownIds.add(Number(product.id));
      byName.set(String(product.name ?? "").trim().toLowerCase(), Number(product.id));
    }

    const counts = new Map<number, number>();
    for (const order of orders ?? []) {
      if (String(order.order_status ?? "").includes("Цуц")) continue;
      const items = Array.isArray(order.items) ? order.items : [];
      for (const raw of items) {
        if (!raw || typeof raw !== "object") continue;
        const item = raw as OrderItem;
        const numericId = Number(item.id ?? item.product_id);
        let productId = Number.isSafeInteger(numericId) && knownIds.has(numericId) ? numericId : undefined;
        if (productId === undefined) {
          productId = byName.get(String(item.name ?? "").trim().toLowerCase());
        }
        if (productId === undefined) continue;
        counts.set(productId, (counts.get(productId) ?? 0) + quantityOf(item));
      }
    }

    const ranked = [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0] - b[0])
      .map(([id, ordered]) => ({ id, ordered }));

    return NextResponse.json({ ranked, source: "orders" });
  } catch (error) {
    console.error("Popular products error:", error);
    return NextResponse.json({ ranked: [], source: "orders" });
  }
}
