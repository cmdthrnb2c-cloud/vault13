import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-access";
import { PREORDER_ORDER_STATUSES } from "@/lib/commerce";
import { mapInventoryError } from "@/lib/inventory";
import { resolveOrderItems, type RequestedLine } from "@/lib/order-items";
import { createSupabaseAdminClient } from "@/lib/supabase-server";

const ORDER_COLUMNS = "id, customer_name, customer_phone, customer_address, payment_method, payment_status, order_status, items, total, created_at, has_preorder, expected_arrival_at, inventory_issue, source, channel, stock_reserved, stock_expires_at, notes, currency, paid_at";

function withOverdueFlag<T extends {
  has_preorder?: boolean;
  expected_arrival_at?: string | null;
  order_status?: string;
}>(order: T) {
  const expectedArrivalAt = order.expected_arrival_at ? new Date(order.expected_arrival_at) : null;
  const hasPastExpectedArrival = Boolean(
    expectedArrivalAt &&
    Number.isFinite(expectedArrivalAt.getTime()) &&
    expectedArrivalAt.getTime() < Date.now()
  );

  return {
    ...order,
    is_overdue: Boolean(
      order.has_preorder &&
      hasPastExpectedArrival &&
      !["Хүргэгдсэн", "Цуцлагдсан"].includes(order.order_status ?? "")
    ),
  };
}

function createdOrderId(data: unknown) {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== "object") return null;
  const id = Number((row as { id?: unknown }).id);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function GET(request: Request) {
  if (!(await requireAdmin(request))) {
    return NextResponse.json({ error: "Нэвтрэх шаардлагатай." }, { status: 401 });
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { error: releaseError } = await supabase.rpc("release_expired_vault13_reservations");
    if (releaseError) {
      console.error("[admin/orders] Хугацаа дууссан нөөц чөлөөлж чадсангүй:", releaseError.message);
    }

    const { data, error } = await supabase
      .from("orders")
      .select(ORDER_COLUMNS)
      .order("created_at", { ascending: false });

    if (error) throw error;
    return NextResponse.json({ orders: (data ?? []).map(withOverdueFlag) });
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: "Захиалга ачаалж чадсангүй.", details },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  if (!(await requireAdmin(request))) {
    return NextResponse.json({ error: "Нэвтрэх шаардлагатай." }, { status: 401 });
  }

  let body: {
    customerName?: unknown;
    customerPhone?: unknown;
    customerAddress?: unknown;
    channel?: unknown;
    paymentMethod?: unknown;
    markPaid?: unknown;
    notes?: unknown;
    items?: unknown;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Хүсэлтийн өгөгдөл буруу байна." }, { status: 400 });
  }

  const customerName = typeof body.customerName === "string" ? body.customerName.trim() : "";
  const customerPhone = typeof body.customerPhone === "string" ? body.customerPhone.trim() : "";
  const customerAddress = typeof body.customerAddress === "string" ? body.customerAddress.trim() : "";
  const notes = typeof body.notes === "string" ? body.notes.trim() : "";
  const channel = body.channel === "INSTAGRAM" || body.channel === "FACEBOOK" || body.channel === "OTHER"
    ? body.channel
    : null;
  const paymentMethod = body.paymentMethod === "CASH" ||
    body.paymentMethod === "TRANSFER" ||
    body.paymentMethod === "QPAY" ||
    body.paymentMethod === "OTHER"
    ? body.paymentMethod
    : null;

  if (
    !customerName || customerName.length > 120 ||
    !customerPhone || customerPhone.length > 40 ||
    !customerAddress || customerAddress.length > 500 ||
    notes.length > 1000 ||
    !channel ||
    !paymentMethod ||
    !Array.isArray(body.items) ||
    body.items.length === 0 ||
    body.items.length > 50
  ) {
    return NextResponse.json({ error: "Захиалгын мэдээлэл дутуу байна." }, { status: 400 });
  }

  const requestedItems = body.items as RequestedLine[];
  const productIds = [...new Set(
    requestedItems
      .map((item) => Number(item.id))
      .filter((id) => Number.isSafeInteger(id) && id > 0)
  )];

  try {
    const supabase = createSupabaseAdminClient();
    const { data, error } = await supabase
      .from("products")
      .select("id, name, category, price, image, stock, availability, variants, listing_status")
      .in("id", productIds);

    if (error) throw error;
    const resolved = resolveOrderItems(data ?? [], requestedItems);
    if ("error" in resolved) {
      return NextResponse.json({ error: resolved.error }, { status: resolved.status });
    }

    const markPaid = body.markPaid === true;
    const { data: created, error: insertError } = await supabase.rpc("create_vault13_order", {
      p_customer_name: customerName,
      p_customer_phone: customerPhone,
      p_customer_address: customerAddress,
      p_payment_method: paymentMethod,
      p_items: resolved.items,
      p_total: resolved.total,
      p_source: "MANUAL",
      p_channel: channel,
      p_payment_status: markPaid ? "PAID" : "PENDING",
      p_order_status: markPaid ? "Төлбөр баталгаажсан" : "Төлбөр хүлээгдэж байна",
      p_notes: notes || null,
    });

    if (insertError) throw insertError;
    const orderId = createdOrderId(created);
    if (!orderId) throw new Error("Захиалгын дугаар алга.");

    const { data: order, error: readError } = await supabase
      .from("orders")
      .select(ORDER_COLUMNS)
      .eq("id", orderId)
      .single();

    if (readError) throw readError;
    return NextResponse.json({ order: withOverdueFlag(order) }, { status: 201 });
  } catch (error) {
    const mapped = mapInventoryError(error);
    if (mapped) {
      return NextResponse.json({ error: mapped.error }, { status: mapped.status });
    }
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: "Захиалга үүсгэж чадсангүй.", details },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  if (!(await requireAdmin(request))) {
    return NextResponse.json({ error: "Нэвтрэх шаардлагатай." }, { status: 401 });
  }

  let body: { id?: unknown; orderStatus?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Хүсэлтийн өгөгдөл буруу байна." }, { status: 400 });
  }

  const id = Number(body.id);
  const orderStatus = PREORDER_ORDER_STATUSES.find(
    (status) => status === body.orderStatus
  );
  if (!Number.isSafeInteger(id) || id <= 0 || !orderStatus) {
    return NextResponse.json({ error: "Захиалгын төлөв буруу байна." }, { status: 400 });
  }

  try {
    const supabase = createSupabaseAdminClient();
    const { error: statusError } = await supabase.rpc("set_vault13_order_status", {
      p_order_id: id,
      p_order_status: orderStatus,
    });
    if (statusError) throw statusError;

    const { data, error } = await supabase
      .from("orders")
      .select(ORDER_COLUMNS)
      .eq("id", id)
      .single();

    if (error) throw error;
    return NextResponse.json({ order: withOverdueFlag(data) });
  } catch (error) {
    const mapped = mapInventoryError(error);
    if (mapped) {
      return NextResponse.json({ error: mapped.error }, { status: mapped.status });
    }
    const details = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: "Захиалгын төлөв шинэчилж чадсангүй.", details },
      { status: 500 }
    );
  }
}
