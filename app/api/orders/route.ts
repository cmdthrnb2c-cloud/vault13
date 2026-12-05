import { NextResponse } from "next/server";
import { createCheckoutToken, hashCheckoutToken } from "@/lib/checkout-auth";
import { mapInventoryError } from "@/lib/inventory";
import { resolveOrderItems, type RequestedLine } from "@/lib/order-items";
import { createSupabaseAdminClient } from "@/lib/supabase-server";

function createdOrderId(data: unknown) {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== "object") return null;
  const id = Number((row as { id?: unknown }).id);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function POST(request: Request) {
  let body: {
    customerName?: unknown;
    customerPhone?: unknown;
    customerAddress?: unknown;
    items?: unknown;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Захиалгын өгөгдөл буруу байна." }, { status: 400 });
  }

  const customerName = typeof body.customerName === "string" ? body.customerName.trim() : "";
  const customerPhone = typeof body.customerPhone === "string" ? body.customerPhone.trim() : "";
  const customerAddress = typeof body.customerAddress === "string" ? body.customerAddress.trim() : "";

  if (
    !customerName || customerName.length > 120 ||
    !customerPhone || customerPhone.length > 40 ||
    !customerAddress || customerAddress.length > 500 ||
    !Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50
  ) {
    return NextResponse.json({ error: "Хэрэглэгч болон барааны мэдээлэл дутуу байна." }, { status: 400 });
  }

  const requestedItems = body.items as RequestedLine[];
  const productIds = [...new Set(requestedItems.map((item) => Number(item.id)).filter((id) => Number.isSafeInteger(id) && id > 0))];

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

    const checkoutToken = createCheckoutToken();
    const { data: created, error: insertError } = await supabase.rpc("create_vault13_order", {
      p_customer_name: customerName,
      p_customer_phone: customerPhone,
      p_customer_address: customerAddress,
      p_payment_method: "QPAY",
      p_items: resolved.items,
      p_total: resolved.total,
      p_source: "STOREFRONT",
      p_channel: "STOREFRONT",
      p_payment_status: "PENDING",
      p_order_status: "Төлбөр хүлээгдэж байна",
      p_checkout_token_hash: hashCheckoutToken(checkoutToken),
    });

    if (insertError) throw insertError;
    const orderId = createdOrderId(created);
    if (!orderId) {
      return NextResponse.json(
        { error: "Захиалга үүссэн боловч дугаарыг уншиж чадсангүй." },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { orderId, total: resolved.total, items: resolved.items, checkoutToken },
      { status: 201 }
    );
  } catch (error) {
    const mapped = mapInventoryError(error);
    if (mapped) {
      return NextResponse.json({ error: mapped.error }, { status: mapped.status });
    }

    console.error("[orders] Захиалга үүсгэхэд алдаа гарлаа:", {
      message: error instanceof Error ? error.message : "Unknown error",
    });

    return NextResponse.json(
      { error: "Захиалга үүсгэж чадсангүй. Өгөгдлийн сангийн тохиргоог шалгана уу." },
      { status: 500 }
    );
  }
}
