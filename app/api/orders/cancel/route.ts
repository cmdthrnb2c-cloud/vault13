import { NextResponse } from "next/server";
import { verifyCheckoutToken } from "@/lib/checkout-auth";
import { mapInventoryError } from "@/lib/inventory";
import { createSupabaseAdminClient } from "@/lib/supabase-server";

export async function POST(request: Request) {
  let body: { orderId?: unknown; checkoutToken?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Захиалгын мэдээлэл буруу байна." }, { status: 400 });
  }

  const orderId = Number(body.orderId);
  if (!Number.isSafeInteger(orderId) || orderId <= 0 || typeof body.checkoutToken !== "string") {
    return NextResponse.json({ error: "Захиалгын дугаар буруу байна." }, { status: 400 });
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { data: order, error } = await supabase
      .from("orders")
      .select("id, payment_status, order_status, source, checkout_token_hash")
      .eq("id", orderId)
      .single();

    if (error) throw error;
    if (!verifyCheckoutToken(body.checkoutToken, order.checkout_token_hash)) {
      return NextResponse.json({ error: "Захиалгын баталгаажуулалт буруу байна." }, { status: 403 });
    }
    if (order.payment_status !== "PENDING" || order.source !== "STOREFRONT") {
      return NextResponse.json({ error: "Энэ захиалгыг цуцлах боломжгүй." }, { status: 409 });
    }
    if (order.order_status === "Цуцлагдсан") {
      return NextResponse.json({ cancelled: true });
    }

    const { error: statusError } = await supabase.rpc("set_vault13_order_status", {
      p_order_id: orderId,
      p_order_status: "Цуцлагдсан",
    });
    if (statusError) throw statusError;

    return NextResponse.json({ cancelled: true });
  } catch (error) {
    const mapped = mapInventoryError(error);
    if (mapped) {
      return NextResponse.json({ error: mapped.error }, { status: mapped.status });
    }
    return NextResponse.json(
      { error: "Захиалгыг цуцалж чадсангүй." },
      { status: 500 }
    );
  }
}
