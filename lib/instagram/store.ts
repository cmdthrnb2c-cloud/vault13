import type { SupabaseClient } from "@supabase/supabase-js";
import { mapInventoryError } from "@/lib/inventory";
import { toBotCatalog, type BotProduct } from "@/lib/instagram/catalog";
import type { InboundInstagramMessage } from "@/lib/instagram/payload";
import type { IgOrderRequest } from "@/lib/instagram/plan";
import type { PlaceResult } from "@/lib/instagram/turn";
import type { Draft } from "@/lib/instagram/types";
import { resolveOrderItems } from "@/lib/order-items";

type Client = SupabaseClient;

type ConversationRow = {
  id: number;
  ig_user_id: string;
  mode: "bot" | "human";
  draft: Draft;
  last_order_id: number | null;
  last_customer_message_at: string | null;
};

function asDraft(value: unknown): Draft {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Draft;
}

function asConversation(value: unknown): ConversationRow | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const id = Number(row.id);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const mode = row.mode === "human" ? "human" : "bot";
  const lastOrderId = Number(row.last_order_id);
  return {
    id,
    ig_user_id: typeof row.ig_user_id === "string" ? row.ig_user_id : "",
    mode,
    draft: asDraft(row.draft),
    last_order_id: Number.isSafeInteger(lastOrderId) && lastOrderId > 0 ? lastOrderId : null,
    last_customer_message_at: typeof row.last_customer_message_at === "string"
      ? row.last_customer_message_at
      : null,
  };
}

async function findConversation(supabase: Client, igUserId: string) {
  const { data, error } = await supabase
    .from("ig_conversations")
    .select("id, ig_user_id, mode, draft, last_order_id, last_customer_message_at")
    .eq("ig_user_id", igUserId)
    .maybeSingle();
  if (error) throw error;
  return asConversation(data);
}

export async function loadBotPaused(supabase: Client) {
  const { data, error } = await supabase
    .from("ig_bot_settings")
    .select("paused")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw error;
  return data?.paused === true;
}

export async function loadCatalog(supabase: Client): Promise<BotProduct[]> {
  const { data, error } = await supabase
    .from("products")
    .select("id, name, category, price, image, images, description, stock, availability, variants, listing_status")
    .order("id", { ascending: true });
  if (error) throw error;
  return toBotCatalog(data);
}

export type ClaimedConversation = {
  duplicate: boolean;
  conversationId: number;
  mode: "bot" | "human";
  paused: boolean;
  draft: Draft;
  recentOrderId: number | null;
  lastCustomerMessageAt: string | null;
};

export async function claimCustomerMessage(
  supabase: Client,
  message: InboundInstagramMessage
): Promise<ClaimedConversation> {
  const paused = await loadBotPaused(supabase);
  let conversation = await findConversation(supabase, message.senderId);
  const receivedAt = new Date(message.timestamp ?? Date.now()).toISOString();

  if (!conversation) {
    const inserted = await supabase
      .from("ig_conversations")
      .insert({
        ig_user_id: message.senderId,
        last_customer_message_at: receivedAt,
        last_message_preview: (message.text || "Зураг").slice(0, 180),
      })
      .select("id, ig_user_id, mode, draft, last_order_id, last_customer_message_at")
      .single();

    if (inserted.error?.code === "23505") {
      conversation = await findConversation(supabase, message.senderId);
    } else if (inserted.error) {
      throw inserted.error;
    } else {
      conversation = asConversation(inserted.data);
    }
  }

  if (!conversation) throw new Error("Instagram conversation could not be saved.");

  const messageInsert = await supabase
    .from("ig_messages")
    .insert({
      conversation_id: conversation.id,
      meta_message_id: message.mid,
      direction: "in",
      sender: "customer",
      body: message.text,
      attachments: message.attachments,
    })
    .select("id")
    .single();

  if (messageInsert.error?.code === "23505") {
    return {
      duplicate: true,
      conversationId: conversation.id,
      mode: conversation.mode,
      paused,
      draft: conversation.draft,
      recentOrderId: conversation.last_order_id,
      lastCustomerMessageAt: conversation.last_customer_message_at,
    };
  }
  if (messageInsert.error) throw messageInsert.error;

  await supabase
    .from("ig_conversations")
    .update({
      last_customer_message_at: receivedAt,
      last_message_preview: (message.text || "Зураг").slice(0, 180),
      updated_at: receivedAt,
    })
    .eq("id", conversation.id);

  return {
    duplicate: false,
    conversationId: conversation.id,
    mode: conversation.mode,
    paused,
    draft: conversation.draft,
    recentOrderId: conversation.last_order_id,
    lastCustomerMessageAt: receivedAt,
  };
}

export async function releaseClaim(supabase: Client, metaMessageId: string) {
  await supabase.from("ig_messages").delete().eq("meta_message_id", metaMessageId);
}

function readPlacedOrder(data: unknown): { id: number; total: number; duplicate: boolean; missing: boolean } | null {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== "object") return null;
  const record = row as Record<string, unknown>;
  if (record.missing === true) return { id: 0, total: 0, duplicate: true, missing: true };
  const id = Number(record.id);
  const total = Number(record.total);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return {
    id,
    total: Number.isFinite(total) ? total : 0,
    duplicate: record.duplicate === true,
    missing: false,
  };
}

async function existingInstagramOrder(supabase: Client, idempotencyKey: string): Promise<PlaceResult | null> {
  const { data, error } = await supabase
    .from("ig_order_keys")
    .select("order_id")
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();
  if (error || !data?.order_id) return null;

  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select("id, total")
    .eq("id", data.order_id)
    .maybeSingle();
  if (orderError || !order) return { ok: true, id: 0, total: 0, duplicate: true };
  return {
    ok: true,
    id: Number(order.id),
    total: Number(order.total),
    duplicate: true,
  };
}

export async function placeInstagramOrder(
  supabase: Client,
  input: { conversationId: number; igUserId: string; order: IgOrderRequest }
): Promise<PlaceResult> {
  const ids = [...new Set(input.order.items.map((item) => item.id))];
  const { data, error } = await supabase
    .from("products")
    .select("id, name, category, price, image, stock, availability, variants, listing_status")
    .in("id", ids);
  if (error) throw error;

  const resolved = resolveOrderItems(
    data ?? [],
    input.order.items.map((item) => ({
      id: item.id,
      quantity: item.quantity,
      variantColor: item.variantColor,
      variantSize: item.variantSize,
    }))
  );

  if ("error" in resolved) {
    const saved = await existingInstagramOrder(supabase, input.order.idempotencyKey);
    if (saved) return saved;
    return { ok: false, error: resolved.error ?? "Захиалгын мэдээлэл буруу байна." };
  }

  const { data: created, error: rpcError } = await supabase.rpc("create_vault13_instagram_order", {
    p_idempotency_key: input.order.idempotencyKey,
    p_conversation_id: input.conversationId,
    p_customer_name: input.order.customerName,
    p_customer_phone: input.order.customerPhone,
    p_customer_address: input.order.customerAddress,
    p_items: resolved.items,
    p_total: resolved.total,
    p_notes: `Instagram чат ${input.igUserId}`.slice(0, 1000),
  });

  if (rpcError) {
    const saved = await existingInstagramOrder(supabase, input.order.idempotencyKey);
    if (saved) return saved;
    const mapped = mapInventoryError(rpcError);
    if (mapped) return { ok: false, error: mapped.error };
    throw rpcError;
  }

  const placed = readPlacedOrder(created);
  if (!placed) return { ok: false, error: "Захиалгын дугаарыг уншиж чадсангүй." };
  if (placed.missing) return { ok: true, id: 0, total: 0, duplicate: true };
  return { ok: true, id: placed.id, total: placed.total, duplicate: placed.duplicate };
}

export async function saveBotTurn(
  supabase: Client,
  input: {
    conversationId: number;
    draft: Draft;
    clearDraft: boolean;
    customerName?: string | null;
    reply: string;
    images: string[];
    intent: string;
    needsFollowup: boolean;
    orderId: number | null;
    sendStatus: "sent" | "failed" | "skipped";
  }
) {
  const now = new Date().toISOString();
  const updates: Record<string, unknown> = {
    draft: input.clearDraft ? {} : input.draft,
    needs_followup: input.needsFollowup,
    last_message_preview: input.reply.slice(0, 180),
    updated_at: now,
  };
  if (input.orderId) updates.last_order_id = input.orderId;
  if (input.customerName) updates.customer_name = input.customerName;

  const { error } = await supabase
    .from("ig_conversations")
    .update(updates)
    .eq("id", input.conversationId);
  if (error) throw error;

  const { error: messageError } = await supabase.from("ig_messages").insert({
    conversation_id: input.conversationId,
    direction: "out",
    sender: "bot",
    body: input.reply,
    attachments: input.images.map((url) => ({ type: "image", url })),
    intent: input.intent,
    send_status: input.sendStatus,
  });
  if (messageError) throw messageError;
}
