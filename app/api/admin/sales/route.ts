import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-access";
import { ulaanbaatarDate } from "@/lib/commerce";
import { summarizeDailySales, type SalesOrder } from "@/lib/sales";
import { createSupabaseAdminClient } from "@/lib/supabase-server";

export async function GET(request: Request) {
  if (!(await requireAdmin(request))) {
    return NextResponse.json({ error: "Нэвтрэх шаардлагатай." }, { status: 401 });
  }

  const day = new URL(request.url).searchParams.get("date") ?? ulaanbaatarDate();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    return NextResponse.json({ error: "Огноо буруу байна." }, { status: 400 });
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase.rpc("vault13_daily_sales", { p_day: day });
    if (!error && data && typeof data === "object") {
      return NextResponse.json({ sales: data });
    }

    const { data: orders, error: ordersError } = await supabase
      .from("orders")
      .select("id, items, total, payment_status, order_status, paid_at, created_at");
    if (ordersError) throw ordersError;

    return NextResponse.json({
      sales: summarizeDailySales((orders ?? []) as SalesOrder[], day),
    });
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: "Борлуулалт тооцоолж чадсангүй.", details },
      { status: 500 }
    );
  }
}
