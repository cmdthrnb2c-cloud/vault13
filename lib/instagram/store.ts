import type { SupabaseClient } from "@supabase/supabase-js";
import { linePrice, matchVariant, toBotCatalog } from "@/lib/instagram/catalog";
import { BURST_WINDOW_MS, isDeliveryQuestion, RECENT_IDENTICAL_REPLY_MS, isRealCustomerMessage } from "@/lib/instagram/burst";
import type { InboundInstagramMessage } from "@/lib/instagram/payload";
import type { IgOrderRequest } from "@/lib/instagram/plan";
import type { ConversationMessage, PlaceResult } from "@/lib/instagram/turn";
import {
  blankConversationContext,
  type ConversationContext,
  type ConversationTurn,
  type Draft,
  type InstagramAttachment,
} from "@/lib/instagram/types";
import {
  replyContainsWebsiteLink,
  startOfUlaanbaatarDayIso,
  websiteAlreadySentToday,
} from "@/lib/instagram/order-site";

type Client = SupabaseClient;

type ConversationRow = {
  id: number;
  mode: "bot" | "human";
  handedOff: boolean;
  draft: Draft;
  context: ConversationContext;
  humanPausedUntil: string | null;
  handoffReason: string | null;
  last_order_id: number | null;
  last_customer_message_at: string | null;
};

function asDraft(value: unknown): Draft {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Draft;
}

function asFactMap(value: unknown): Record<string, string | number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).flatMap(([key, entry]) =>
      typeof entry === "string" || (typeof entry === "number" && Number.isFinite(entry))
        ? [[key, entry]]
        : []
    ),
  );
}

function asContext(value: unknown): ConversationContext {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return blankConversationContext();
  }
  const row = value as Record<string, unknown>;
  const currentProductId = Number(row.currentProductId);
  const selectedQuantity = Number(row.selectedQuantity);
  const budget = Number(row.budget);
  const mediaEvidence = row.mediaEvidence && typeof row.mediaEvidence === "object"
    && !Array.isArray(row.mediaEvidence)
    ? row.mediaEvidence as Record<string, unknown>
    : null;
  const attachmentTypes = Array.isArray(mediaEvidence?.attachmentTypes)
    ? mediaEvidence.attachmentTypes.filter((entry): entry is string => typeof entry === "string")
    : [];
  const observations = Array.isArray(mediaEvidence?.observations)
    ? mediaEvidence.observations.filter((entry): entry is string => typeof entry === "string")
    : [];
  const candidateProductIds = Array.isArray(mediaEvidence?.candidateProductIds)
    ? mediaEvidence.candidateProductIds.flatMap((entry) => {
        const id = Number(entry);
        return Number.isSafeInteger(id) && id > 0 ? [id] : [];
      })
    : [];
  const mediaConfidence = Number(mediaEvidence?.confidence);
  return {
    ...(Number.isSafeInteger(currentProductId) && currentProductId > 0
      ? { currentProductId }
      : {}),
    ...(typeof row.selectedColor === "string" ? { selectedColor: row.selectedColor } : {}),
    ...(typeof row.selectedSize === "string" ? { selectedSize: row.selectedSize } : {}),
    ...(Number.isSafeInteger(selectedQuantity) && selectedQuantity > 0
      ? { selectedQuantity }
      : {}),
    ...(Number.isSafeInteger(budget) && budget > 0 ? { budget } : {}),
    ...(typeof row.unresolvedQuestion === "string"
      ? { unresolvedQuestion: row.unresolvedQuestion }
      : {}),
    ...(typeof row.lastIntent === "string" ? { lastIntent: row.lastIntent } : {}),
    ...(mediaEvidence
      ? {
          mediaEvidence: {
            attachmentTypes,
            observations,
            candidateProductIds,
            confidence: Number.isFinite(mediaConfidence) && mediaConfidence >= 0
              ? mediaConfidence
              : 0,
          },
        }
      : {}),
    confirmed: asFactMap(row.confirmed),
    assumptions: asFactMap(row.assumptions),
  };
}

function asConversation(value: unknown): ConversationRow | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const id = Number(row.id);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const lastOrderId = Number(row.last_order_id);
  const mode = row.mode === "human" ? "human" : "bot";
  const updatedAt = typeof row.updated_at === "string" ? row.updated_at : null;
  const storedPauseUntil = typeof row.human_paused_until === "string" ? row.human_paused_until : null;
  const updatedAtMs = updatedAt ? Date.parse(updatedAt) : Number.NaN;
  const legacyPauseUntil = mode === "human" && row.handoff_reason === "human_reply" && Number.isFinite(updatedAtMs)
    ? new Date(updatedAtMs + HUMAN_REPLY_PAUSE_MS).toISOString() : null;
  return {
    id,
    mode,
    handedOff: row.handed_off === true,
    draft: asDraft(row.draft),
    context: asContext(row.context),
    humanPausedUntil: storedPauseUntil ?? legacyPauseUntil,
    handoffReason: typeof row.handoff_reason === "string" ? row.handoff_reason : null,
    last_order_id: Number.isSafeInteger(lastOrderId) && lastOrderId > 0 ? lastOrderId : null,
    last_customer_message_at: typeof row.last_customer_message_at === "string"
      ? row.last_customer_message_at
      : null,
  };
}

const HUMAN_REPLY_PAUSE_MS = 4 * 60 * 60 * 1000;

function isMissingColumn(error: { code?: string | null; message?: string | null } | null | undefined, column: string) {
  if (!error || !error.message?.toLowerCase().includes(column.toLowerCase())) return false;
  return error.code === "42703" || error.code === "PGRST204"
    || error.message.toLowerCase().includes("does not exist")
    || error.message.toLowerCase().includes("could not find")
    || error.message.toLowerCase().includes("schema cache");
}

export async function findConversation(supabase: Client, igUserId: string) {
  const optionalColumns = ["context", "human_paused_until"];
  const baseColumns = "id, mode, handed_off, draft, handoff_reason, updated_at, last_order_id, last_customer_message_at";
  while (true) {
    const { data, error } = await supabase
      .from("ig_conversations")
      .select([baseColumns, ...optionalColumns].join(", "))
      .eq("ig_user_id", igUserId)
      .maybeSingle();
    if (error) {
      const missing = optionalColumns.find((column) => isMissingColumn(error, column));
      if (missing) {
        optionalColumns.splice(optionalColumns.indexOf(missing), 1);
        continue;
      }
      throw error;
    }
    return asConversation(data);
  }
}

async function updateConversationFields(
  supabase: Client,
  filter: { column: "id" | "ig_user_id"; value: number | string },
  fields: Record<string, unknown>,
) {
  const updates = { ...fields };
  while (true) {
    const { error } = await supabase.from("ig_conversations").update(updates).eq(filter.column, filter.value);
    if (!error) return;
    const missing = ["context", "human_paused_until"].find((column) =>
      column in updates && isMissingColumn(error, column)
    );
    if (missing) {
      delete updates[missing];
      continue;
    }
    throw error;
  }
}

async function resumeExpiredHumanPause(supabase: Client, conversation: ConversationRow) {
  const pauseUntil = conversation.humanPausedUntil ? Date.parse(conversation.humanPausedUntil) : Number.NaN;
  if (conversation.mode !== "human" || !Number.isFinite(pauseUntil) || pauseUntil > Date.now()) return conversation;
  await updateConversationFields(supabase, { column: "id", value: conversation.id }, {
    mode: "bot",
    human_paused_until: null,
    ...(conversation.handoffReason === "human_reply" ? { handoff_reason: null } : {}),
    updated_at: new Date().toISOString(),
  });
  return { ...conversation, mode: "bot" as const, humanPausedUntil: null };
}

export async function loadBotPaused(supabase: Client) {
  const { data, error } = await supabase.from("ig_bot_settings").select("paused").eq("id", 1).maybeSingle();
  if (error) throw error;
  return data?.paused === true;
}

export async function loadCatalog(supabase: Client) {
  const { data, error } = await supabase.from("products").select("*").order("id", { ascending: true });
  if (error) throw error;
  return toBotCatalog(data);
}

export async function loadRecentMessages(
  supabase: Client,
  conversationId: number
): Promise<ConversationMessage[]> {
  const { data, error } = await supabase
    .from("ig_messages")
    .select("sender, body")
    .eq("conversation_id", conversationId)
    .order("id", { ascending: false })
    .limit(12);
  if (error) throw error;

  return (data ?? [])
    .filter((message): message is {
      sender: ConversationMessage["sender"];
      body: string;
    } =>
      (message.sender === "customer" || message.sender === "bot" || message.sender === "admin") &&
      typeof message.body === "string"
    )
    .map((message) => ({
      sender: message.sender,
      body: message.body,
    }))
    .reverse();
}

export type ClaimedConversation = {
  duplicate: boolean;
  conversationId: number;
  mode: "bot" | "human";
  handedOff: boolean;
  paused: boolean;
  draft: Draft;
  recentOrderId: number | null;
  lastCustomerMessageAt: string | null;
  lastBotReply: string | null;
  lastBotReplyAt: string | null;
  previousPostCaption?: string;
  recentTurns: ConversationTurn[];
  websiteLinkSentToday: boolean;
  context: ConversationContext;
};

export async function recentConversationTurns(supabase: Client, conversationId: number, currentId: number) {
  const { data, error } = await supabase
    .from("ig_messages")
    .select("id, direction, sender, body, send_status, attachments, created_at, intent")
    .eq("conversation_id", conversationId)
    .order("id", { ascending: false })
    .limit(10);
  if (error) throw error;
  // A delivered assortment starts a new selection. Don't recover a previous
  // product or contact request from older turns after the buyer starts over.
  const overview = data?.find(row => row.id < currentId && row.intent === "watch_overview"
    && row.direction === "out" && row.sender === "bot" && row.send_status === "sent");
  const current = data?.find(row => row.id === currentId);
  const previous = data?.find(row => row.id < currentId && row.direction === "in");
  const gap = Date.parse(current?.created_at) - Date.parse(previous?.created_at);
  const previousPostCaption = gap >= 0 && gap <= BURST_WINDOW_MS && Array.isArray(previous?.attachments)
    ? previous.attachments.find((item: { type?: string }) => ["ig_post", "share", "ig_reel", "reel"].includes(item?.type ?? ""))?.caption
    : undefined;
  const recentTurns = (data ?? []).reverse().flatMap((row) => {
    // Do not repeat the address or approval code in a future model prompt.
    const raw = typeof row.body === "string" ? row.body.trim() : "";
    const text = row.intent === "order_review" ? "Захиалгын мэдээллийг шалгуулахаар илгээсэн."
      : row.sender === "customer" ? raw
        .replace(/^(?:батлах|batlah|batlakh) +[0-9]{4}$/i, "Захиалгын хариу")
        .replace(/(?<!\d)(?:\+?976[ -]?)?[5-9]\d{3}[ -]?\d{4}(?!\d)/g, "[утас]")
        .replace(/(?:^|\s)(?:хаяг|hayag|hayg|address)(?:\s*[:-]\s*|\s+)[^?？]+$/i, " [хаяг]").trim()
      : raw;
    // The webhook passes the current inbound separately. Counting it again
    // would switch languages on the very first foreign message.
    if (!text || row.id >= currentId || (row.direction === "out" && row.send_status !== "sent")) return [];
    if (overview && row.id < overview.id) return [];
    return [{
      role: row.direction === "out"
        ? row.sender === "admin" ? "admin" as const : "bot" as const
        : "customer" as const,
      text,
      createdAt: typeof row.created_at === "string" ? row.created_at : null,
    }];
  });
  return { recentTurns, previousPostCaption: typeof previousPostCaption === "string" ? previousPostCaption.slice(0, 500) : undefined };
}

export async function conversationWebsiteLinkSentToday(
  supabase: Client,
  conversationId: number,
  now = Date.now(),
) {
  const since = startOfUlaanbaatarDayIso(now);
  const { data, error } = await supabase
    .from("ig_messages")
    .select("body, send_status")
    .eq("conversation_id", conversationId)
    .eq("direction", "out")
    .eq("sender", "bot")
    .gte("created_at", since);
  if (error) throw error;
  return (data ?? []).some((row) => {
    const status = typeof row.send_status === "string" ? row.send_status : "";
    if (status && status !== "sent" && status !== "stored") return false;
    return typeof row.body === "string" && replyContainsWebsiteLink(row.body);
  });
}

async function claimedWebsiteLinkSentToday(
  supabase: Client,
  conversationId: number,
  recentTurns: ConversationTurn[],
) {
  try {
    if (await conversationWebsiteLinkSentToday(supabase, conversationId)) return true;
  } catch (error) {
    console.warn("[instagram] website link history lookup failed", error instanceof Error ? error.message : "error");
  }
  return websiteAlreadySentToday(recentTurns);
}

async function latestBotReply(supabase: Client, conversationId: number) {
  const { data, error } = await supabase
    .from("ig_messages")
    .select("body, created_at")
    .eq("conversation_id", conversationId)
    .eq("direction", "out")
    .eq("sender", "bot")
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  const body = typeof data?.body === "string" && data.body.trim() ? data.body : null;
  if (!body) return null;
  return {
    body,
    createdAt: typeof data?.created_at === "string" ? data.created_at : null,
  };
}

export async function claimCustomerMessage(
  supabase: Client,
  message: InboundInstagramMessage
): Promise<ClaimedConversation> {
  const paused = await loadBotPaused(supabase);
  let conversation = await findConversation(supabase, message.senderId);
  if (conversation) conversation = await resumeExpiredHumanPause(supabase, conversation);
  const incomingAt = message.timestamp ?? Date.now();
  const receivedAt = new Date(incomingAt).toISOString();

  if (!conversation) {
    const inserted = await supabase.from("ig_conversations").insert({
      ig_user_id: message.senderId,
      last_customer_message_at: receivedAt,
      last_message_preview: message.contextOnly
        ? "Instagram referral context"
        : (message.text || "Зураг").slice(0, 180),
    });
    if (inserted.error && inserted.error.code !== "23505") throw inserted.error;
    conversation = await findConversation(supabase, message.senderId);
  }

  if (!conversation) throw new Error("Instagram conversation could not be saved.");

  const messageInsert = await supabase.from("ig_messages").insert({
    conversation_id: conversation.id,
    meta_message_id: message.mid,
    direction: "in",
    sender: "customer",
    body: message.contextOnly
      ? `[Instagram referral context] ${JSON.stringify(message.referral ?? {})}`
      : message.text,
    attachments: message.attachments,
  }).select("id").single();

  if (messageInsert.error?.code === "23505") {
    return {
      duplicate: true,
      conversationId: conversation.id,
      mode: conversation.mode,
      handedOff: conversation.handedOff,
      paused,
      draft: conversation.draft,
      recentOrderId: conversation.last_order_id,
      lastCustomerMessageAt: conversation.last_customer_message_at,
      lastBotReply: null,
      lastBotReplyAt: null,
      recentTurns: [],
      websiteLinkSentToday: false,
      context: conversation.context,
    };
  }
  if (messageInsert.error) throw messageInsert.error;

  const previous = conversation.last_customer_message_at
    ? Date.parse(conversation.last_customer_message_at)
    : 0;
  const lastAt = new Date(Math.max(previous, incomingAt)).toISOString();
  const conversationUpdates: Record<string, unknown> = {
    last_customer_message_at: lastAt,
    last_message_preview: (message.text || "Зураг").slice(0, 180),
  };
  if (conversation.mode !== "human") conversationUpdates.updated_at = lastAt;
  await updateConversationFields(supabase, { column: "id", value: conversation.id }, conversationUpdates);

  const latest = await latestBotReply(supabase, conversation.id);
  const recent = await recentConversationTurns(supabase, conversation.id, Number(messageInsert.data?.id));
  return {
    duplicate: false,
    conversationId: conversation.id,
    mode: conversation.mode,
    handedOff: conversation.handedOff,
    paused,
    draft: conversation.draft,
    recentOrderId: conversation.last_order_id,
    lastCustomerMessageAt: lastAt,
    lastBotReply: latest?.body ?? null,
    lastBotReplyAt: latest?.createdAt ?? null,
    ...recent,
    websiteLinkSentToday: await claimedWebsiteLinkSentToday(supabase, conversation.id, recent.recentTurns),
    context: conversation.context,
  };
}

function isMissingProductColumn(error: { code?: string | null; message?: string | null } | null | undefined) {
  if (!error) return false;
  if (error.code === "42703" || error.code === "PGRST204") return true;
  const message = (error.message ?? "").toLowerCase();
  return message.includes("product_id") && (
    message.includes("does not exist")
    || message.includes("could not find")
    || message.includes("schema cache")
  );
}

export async function findOutgoingProductId(supabase: Client, metaMessageId: string) {
  const { data, error } = await supabase
    .from("ig_messages")
    .select("product_id")
    .eq("meta_message_id", metaMessageId)
    .eq("direction", "out")
    .maybeSingle();
  if (error && isMissingProductColumn(error)) return null;
  if (error) throw error;
  const id = Number(data?.product_id);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function hasImageAttachment(value: unknown) {
  const attachments = Array.isArray(value) ? value : [];
  return attachments.some((item) => {
    if (!item || typeof item !== "object") return false;
    const type = (item as { type?: unknown }).type;
    return type === "image" || type === "share" || type === "ig_post" || type === "ig_reel" || type === "reel" || type === "ig_ad";
  });
}

export async function customerImageFollowed(
  supabase: Client,
  conversationId: number,
  afterMetaMessageId: string,
) {
  const { data: current, error: currentError } = await supabase
    .from("ig_messages")
    .select("id")
    .eq("meta_message_id", afterMetaMessageId)
    .maybeSingle();
  if (currentError) throw currentError;
  const currentId = Number(current?.id);
  if (!Number.isSafeInteger(currentId) || currentId <= 0) return false;
  const { data, error } = await supabase
    .from("ig_messages")
    .select("attachments")
    .eq("conversation_id", conversationId)
    .eq("direction", "in")
    .gt("id", currentId);
  if (error) throw error;
  return (data ?? []).some((row) => hasImageAttachment(row.attachments));
}

export async function customerImagePreceded(
  supabase: Client,
  conversationId: number,
  beforeMetaMessageId: string,
  windowMs: number,
) {
  const { data: current, error: currentError } = await supabase
    .from("ig_messages")
    .select("id, created_at")
    .eq("meta_message_id", beforeMetaMessageId)
    .maybeSingle();
  if (currentError) throw currentError;
  const currentId = Number(current?.id);
  const createdAt = Date.parse(typeof current?.created_at === "string" ? current.created_at : "");
  if (!Number.isSafeInteger(currentId) || currentId <= 0 || !Number.isFinite(createdAt)) return false;
  const since = new Date(createdAt - windowMs).toISOString();
  const { data, error } = await supabase
    .from("ig_messages")
    .select("attachments")
    .eq("conversation_id", conversationId)
    .eq("direction", "in")
    .lt("id", currentId)
    .gte("created_at", since);
  if (error) throw error;
  return (data ?? []).some((row) => hasImageAttachment(row.attachments));
}

export async function isRecordedOutgoingMessage(supabase: Client, metaMessageId: string) {
  if (!metaMessageId) return false;
  const { data, error } = await supabase
    .from("ig_messages")
    .select("id")
    .eq("meta_message_id", metaMessageId)
    .eq("direction", "out")
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export async function hasCustomerMessageSinceLastBotReply(supabase: Client, conversationId: number, pendingId?: number, mediaMid?: string) {
  const { data: lastSent, error: botError } = await supabase
    .from("ig_messages")
    .select("id")
    .eq("conversation_id", conversationId)
    .eq("direction", "out")
    .eq("send_status", "sent")
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (botError) throw botError;
  const lastSentId = Number(lastSent?.id);
  let customers = supabase
    .from("ig_messages")
    .select("id, body, attachments, meta_message_id")
    .eq("conversation_id", conversationId)
    .eq("direction", "in")
    .eq("sender", "customer");
  if (Number.isSafeInteger(lastSentId) && lastSentId > 0) customers = customers.gt("id", lastSentId);
  const { data, error } = await customers;
  if (error) throw error;
  // A standalone post must yield to a later delivery question in another webhook.
  if (mediaMid) {
    const media = data?.find(row => row.meta_message_id === mediaMid);
    if (media && data?.some(row => row.id > media.id && isDeliveryQuestion(row.body ?? ""))) return false;
  }
  if (pendingId) {
    // Two workers can reserve different answers before either finishes sending.
    let pending = supabase.from("ig_messages").select("id, send_status")
      .eq("conversation_id", conversationId).eq("direction", "out")
      .lt("id", pendingId)
      .gte("created_at", new Date(Date.now() - 30000).toISOString());
    const latest = Math.max(...(data ?? []).map(row => Number(row.id)));
    if (Number.isSafeInteger(latest)) pending = pending.gt("id", latest);
    const earlier = await pending;
    if (earlier.error) throw earlier.error;
    if (earlier.data?.some(row => row.send_status === "stored" || row.send_status === "sent")) return false;
  }
  const since = new Date(Date.now() - RECENT_IDENTICAL_REPLY_MS).toISOString();
  const { data: recent, error: recentError } = await supabase
    .from("ig_messages")
    .select("body, meta_message_id")
    .eq("conversation_id", conversationId)
    .eq("direction", "out")
    .eq("sender", "bot")
    .eq("send_status", "sent")
    .gte("created_at", since);
  if (recentError) throw recentError;
  const bodies = (recent ?? []).flatMap((row) => typeof row.body === "string" ? [row.body] : []);
  const mids = new Set((recent ?? []).flatMap((row) => typeof row.meta_message_id === "string" ? [row.meta_message_id] : []));
  return (data ?? []).some((row) => isRealCustomerMessage({
    body: typeof row.body === "string" ? row.body : "",
    attachments: row.attachments,
    metaMessageId: typeof row.meta_message_id === "string" ? row.meta_message_id : null,
  }, bodies, mids));
}

export async function recentBotReplyBodies(supabase: Client, conversationId: number, windowMs: number) {
  const since = new Date(Date.now() - windowMs).toISOString();
  const { data, error } = await supabase
    .from("ig_messages")
    .select("body")
    .eq("conversation_id", conversationId)
    .eq("direction", "out")
    .eq("sender", "bot")
    .eq("send_status", "sent")
    .gte("created_at", since);
  if (error) throw error;
  return (data ?? []).flatMap((row) => typeof row.body === "string" && row.body.trim() ? [row.body] : []);
}

export async function earlierBotReply(
  supabase: Client,
  conversationId: number,
  beforeMessageId: number,
  windowMs: number,
) {
  const since = new Date(Date.now() - windowMs).toISOString();
  const { data, error } = await supabase
    .from("ig_messages")
    .select("body")
    .eq("conversation_id", conversationId)
    .eq("direction", "out")
    .eq("sender", "bot")
    .lt("id", beforeMessageId)
    .gte("created_at", since)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return typeof data?.body === "string" && data.body.trim() ? data.body : null;
}

export async function discardPendingBotReply(supabase: Client, messageId: number) {
  const { error } = await supabase
    .from("ig_messages")
    .delete()
    .eq("id", messageId)
    .eq("sender", "bot")
    .eq("send_status", "stored");
  if (error) throw error;
}

export async function releaseClaim(supabase: Client, metaMessageId: string) {
  await supabase.from("ig_messages").delete().eq("meta_message_id", metaMessageId);
}

export async function recordPendingBotReply(
  supabase: Client,
  input: { conversationId: number; reply: string; intent: string },
) {
  const { data, error } = await supabase.from("ig_messages").insert({
    conversation_id: input.conversationId,
    direction: "out",
    sender: "bot",
    body: input.reply.slice(0, 1000),
    attachments: [],
    intent: input.intent,
    send_status: "stored",
  }).select("id").single();
  if (error) throw error;
  const id = Number(data?.id);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Pending Instagram reply could not be saved.");
  return id;
}

// The final text depends on the database result. Save it before sending so
// a fast outgoing Instagram echo can match this row and won't pause the bot.
export async function updatePendingCheckoutReply(
  supabase: Client, conversationId: number, pendingId: number, reply: string, intent: string,
) {
  const { error } = await supabase.from("ig_messages")
    .update({ body: reply.slice(0, 1000), intent })
    .eq("id", pendingId).eq("conversation_id", conversationId)
    .eq("sender", "bot").eq("send_status", "stored").eq("intent", "order_submit");
  if (error) throw error;
}

export async function pauseConversationAfterHumanReply(
  supabase: Client,
  input: {
    igUserId: string;
    metaMessageId: string;
    text: string;
    attachments: InboundInstagramMessage["attachments"];
    isEcho: boolean;
    appId: string | null;
    ownAppId: string | null;
  },
) {
  if (!input.igUserId || !input.metaMessageId) return;
  const { data: existingOutgoing, error: outgoingError } = await supabase
    .from("ig_messages").select("id")
    .eq("meta_message_id", input.metaMessageId)
    .eq("direction", "out")
    .maybeSingle();
  if (outgoingError) throw outgoingError;
  if (existingOutgoing) return;
  let conversation = await findConversation(supabase, input.igUserId);
  if (!conversation) {
    const created = await supabase.from("ig_conversations").insert({
      ig_user_id: input.igUserId,
      mode: "human",
      last_message_preview: input.text.slice(0, 180),
    });
    if (created.error && created.error.code !== "23505") throw created.error;
    conversation = await findConversation(supabase, input.igUserId);
  }
  if (!conversation) return;

  if (input.appId && input.ownAppId && input.appId === input.ownAppId) return;
  if (input.attachments.length) {
    const { data, error } = await supabase.from("ig_messages").select("id")
      .eq("conversation_id", conversation.id).eq("direction", "out").eq("sender", "bot")
      .contains("attachments", [{ mediaId: input.metaMessageId }]).limit(1).maybeSingle();
    if (error) throw error;
    if (data) return;
  }
  if (input.isEcho) {
    const pendingSince = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const body = input.text.slice(0, 1000);
    const { data: pendingBotReply, error: pendingError } = await supabase
      .from("ig_messages").select("id")
      .eq("conversation_id", conversation.id)
      .eq("direction", "out")
      .eq("sender", "bot")
      .eq("send_status", "stored")
      .eq("body", body)
      .gte("created_at", pendingSince)
      .limit(1)
      .maybeSingle();
    if (pendingError) throw pendingError;
    if (pendingBotReply) return;
    const { data: recentBotReply, error: recentError } = await supabase
      .from("ig_messages").select("id")
      .eq("conversation_id", conversation.id)
      .eq("direction", "out")
      .eq("sender", "bot")
      .eq("body", body)
      .gte("created_at", pendingSince)
      .limit(1)
      .maybeSingle();
    if (recentError) throw recentError;
    if (recentBotReply) return;
  }

  const now = new Date();
  const until = new Date(now.getTime() + HUMAN_REPLY_PAUSE_MS).toISOString();
  const inserted = await supabase.from("ig_messages").insert({
    conversation_id: conversation.id,
    meta_message_id: input.metaMessageId,
    direction: "out",
    sender: "admin",
    body: input.text.slice(0, 1000),
    attachments: input.attachments,
    send_status: "sent",
  });
  if (inserted.error && inserted.error.code !== "23505") throw inserted.error;

  await updateConversationFields(supabase, { column: "id", value: conversation.id }, {
    mode: "human",
    human_paused_until: until,
    handoff_reason: "human_reply",
    last_message_preview: input.text.slice(0, 180),
    updated_at: now.toISOString(),
  });
}

function readPlacedOrder(data: unknown) {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== "object") return null;
  const record = row as Record<string, unknown>;
  if (record.missing === true) return { id: 0, total: 0, duplicate: true };
  const id = Number(record.id);
  const total = Number(record.total);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return { id, total: Number.isFinite(total) ? total : 0, duplicate: record.duplicate === true };
}

// Only the locked, already-sent review in the database can supply the SKU,
// price and contact fields. Never build a purchase from a model response.
export async function confirmInstagramReview(
  supabase: Client,
  conversationId: number,
  reviewId: string,
  inboundMid: string,
) {
  try {
    const { data, error } = await supabase.rpc("confirm_vault13_instagram_order", {
      p_conversation_id: conversationId,
      p_review_id: reviewId,
      p_inbound_mid: inboundMid,
    });
    if (error) {
      if (/CHAT_PAUSED|STALE_CONFIRMATION|INVALID_REVIEW|INVALID_CONFIRMATION/.test(error.message)) {
        return { status: "superseded" as const };
      }
      if (/ITEM_CHANGED|TOTAL_MISMATCH|INSUFFICIENT_STOCK|VARIANT_NOT_FOUND|PRODUCT_NOT_FOUND/.test(error.message)) {
        return { status: "changed" as const };
      }
      return { status: "unknown" as const };
    }
    const placed = readPlacedOrder(data);
    if (!placed || placed.id <= 0 || !Number.isSafeInteger(placed.total) || placed.total <= 0) {
      return { status: "unknown" as const };
    }
    return { status: "saved" as const, ...placed };
  } catch {
    // A transport timeout may follow a successful commit. Never retry with
    // a new review key or tell the buyer that the order was rejected.
    return { status: "unknown" as const };
  }
}

export async function placeInstagramOrder(
  supabase: Client,
  input: { conversationId: number; order: IgOrderRequest }
): Promise<PlaceResult> {
  const ids = [...new Set(input.order.items.map((item) => item.id))];
  const { data, error } = await supabase.from("products").select("*").in("id", ids);
  if (error) throw error;

  const catalog = toBotCatalog(data);
  const items = [];
  let total = 0;

  for (const requested of input.order.items) {
    const product = catalog.find((entry) => entry.id === requested.id);
    if (!product) return { ok: false, error: "Бараа олдсонгүй. Захиалга хадгалаагүй." };
    const variant = requested.variantColor ? matchVariant(product, requested.variantColor) : null;
    const price = linePrice(product, requested.variantColor);
    if (!price) return { ok: false, error: `${product.name}-ийн үнэ системд алга. Захиалга хадгалаагүй.` };
    total += price * requested.quantity;
    items.push({
      product_id: product.id,
      name: product.name,
      category: product.category,
      image: variant?.images?.[0] || product.image,
      availability: variant?.availability ?? product.availability,
      quantity: requested.quantity,
      variant_color: requested.variantColor ?? null,
      variant_size: requested.variantSize ?? null,
    });
  }

  const { data: created, error: rpcError } = await supabase.rpc("create_vault13_instagram_order", {
    p_idempotency_key: input.order.idempotencyKey,
    p_conversation_id: input.conversationId,
    p_customer_name: input.order.customerName,
    p_customer_phone: input.order.customerPhone,
    p_customer_address: input.order.customerAddress,
    p_items: items,
    p_total: total,
  });

  if (rpcError) {
    const details = rpcError.message ?? "";
    if (details.includes("INSUFFICIENT_STOCK")) {
      return { ok: false, error: "Үлдэгдэл хүрэлцэхгүй байна. Захиалга хадгалаагүй." };
    }
    if (details.includes("PRICE_MISSING") || details.includes("TOTAL_MISMATCH")) {
      return { ok: false, error: "Үнэ каталогтой таарахгүй байна. Захиалга хадгалаагүй." };
    }
    throw rpcError;
  }

  const placed = readPlacedOrder(created);
  if (!placed || placed.id <= 0) return { ok: false, error: "Захиалгын дугаарыг уншиж чадсангүй." };
  return { ok: true, ...placed };
}

export async function recordConversationHandoff(
  supabase: Client,
  input: {
    conversationId: number;
    reason: string;
    question: string;
    notifyStatus: "sent" | "failed" | "skipped";
    notifyError: string | null;
  },
) {
  const now = new Date().toISOString();
  await updateConversationFields(supabase, { column: "id", value: input.conversationId }, {
    handed_off: true,
    handoff_reason: input.reason,
    handoff_question: input.question.slice(0, 500),
    handoff_notify_status: input.notifyStatus,
    handoff_notify_error: input.notifyError,
    handoff_notified_at: input.notifyStatus === "sent" ? now : null,
    needs_followup: true,
    updated_at: now,
  });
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
    deliveredMedia?: InstagramAttachment[];
    intent: string;
    needsFollowup: boolean;
    orderId: number | null;
    sendStatus: "sent" | "failed" | "skipped";
    handoff?: {
      reason: string;
      question: string;
      notifyStatus: "sent" | "failed" | "skipped";
      notifyError: string | null;
    } | null;
    metaMessageId?: string | null;
    pendingMessageId?: number | null;
    context?: ConversationContext;
  }
) {
  const now = new Date().toISOString();
  const updates: Record<string, unknown> = {
    // A confirmed checkout already cleared the exact review in its transaction.
    // A delayed receipt must not erase a subsequent draft.
    ...(input.orderId ? {} : { draft: input.clearDraft ? {} : input.draft }),
    needs_followup: input.needsFollowup,
    last_message_preview: input.intent === "order_review"
      ? "Захиалгын мэдээллийг шалгуулахаар илгээсэн." : input.reply.slice(0, 180),
    updated_at: now,
  };
  // The checkout transaction also owns last_order_id, including on retries.
  if (input.customerName) updates.customer_name = input.customerName;
  if (input.context) updates.context = input.context;
  if (input.handoff) {
    updates.handed_off = true;
    updates.handoff_reason = input.handoff.reason;
    updates.handoff_question = input.handoff.question.slice(0, 500);
    updates.handoff_notify_status = input.handoff.notifyStatus;
    updates.handoff_notify_error = input.handoff.notifyError;
    updates.handoff_notified_at = input.handoff.notifyStatus === "sent" ? now : null;
    updates.needs_followup = true;
  }

  await updateConversationFields(supabase, { column: "id", value: input.conversationId }, updates);

  const productId = input.intent === "watch_overview" ? null : input.draft.productId;
  const row = {
    conversation_id: input.conversationId,
    meta_message_id: input.metaMessageId ?? null,
    direction: "out" as const,
    sender: "bot" as const,
    body: input.reply,
    attachments: input.deliveredMedia ?? input.images.map((url) => ({ type: "image", url })),
    intent: input.intent,
    send_status: input.sendStatus,
  };
  let messageError: { code?: string | null; message?: string | null } | null = null;
  if (input.pendingMessageId) {
    const updated = await supabase.from("ig_messages").update({
      ...row,
      product_id: Number.isSafeInteger(productId) && (productId ?? 0) > 0 ? productId : null,
    }).eq("id", input.pendingMessageId);
    messageError = updated.error;
    if (messageError && isMissingProductColumn(messageError)) {
      messageError = (await supabase.from("ig_messages").update(row).eq("id", input.pendingMessageId)).error;
    }
  } else {
    messageError = (await supabase.from("ig_messages").insert({
      ...row,
      product_id: Number.isSafeInteger(productId) && (productId ?? 0) > 0 ? productId : null,
    })).error;
    if (messageError && isMissingProductColumn(messageError)) {
      messageError = (await supabase.from("ig_messages").insert(row)).error;
    }
  }
  if (messageError) throw messageError;
}

export async function claimComment(
  supabase: Client,
  comment: {
    commentId: string;
    mediaId: string | null;
    fromId: string;
    username: string | null;
    text: string;
    permalink: string | null;
    status?: string;
  }
) {
  const inserted = await supabase.from("instagram_comments").insert({
    comment_id: comment.commentId,
    media_id: comment.mediaId,
    from_id: comment.fromId,
    username: comment.username,
    text: comment.text,
    permalink: comment.permalink,
    status: comment.status ?? "processing",
  }).select("id").single();

  if (inserted.error?.code === "23505") return { duplicate: true as const };
  if (inserted.error) throw inserted.error;
  return { duplicate: false as const };
}

export async function finishComment(
  supabase: Client,
  commentId: string,
  update: {
    status: "replied" | "skipped" | "failed" | "handed_off";
    replyText?: string | null;
    publicReply?: string | null;
    handoffReason?: string | null;
  }
) {
  const { error } = await supabase.from("instagram_comments").update({
    status: update.status,
    reply_text: update.replyText ?? null,
    public_reply: update.publicReply ?? null,
    handoff_reason: update.handoffReason ?? null,
  }).eq("comment_id", commentId);
  if (error) throw error;
}

export async function handoffCommentAuthor(
  supabase: Client,
  input: {
    fromId: string;
    username: string | null;
    question: string;
    reason: string;
    notifyStatus: "sent" | "failed" | "skipped";
    notifyError: string | null;
  }
) {
  const existing = await findConversation(supabase, input.fromId);
  const now = new Date().toISOString();
  const fields = {
    handed_off: true,
    handoff_reason: input.reason,
    handoff_question: input.question.slice(0, 500),
    handoff_notify_status: input.notifyStatus,
    handoff_notify_error: input.notifyError,
    handoff_notified_at: input.notifyStatus === "sent" ? now : null,
    needs_followup: true,
    ig_username: input.username,
    last_message_preview: input.question.slice(0, 180),
    updated_at: now,
  };

  if (existing) {
    const { error } = await supabase.from("ig_conversations").update(fields).eq("id", existing.id);
    if (error) throw error;
    return existing.id;
  }

  const created = await supabase.from("ig_conversations").insert({
    ig_user_id: input.fromId,
    ...fields,
  }).select("id").single();
  if (created.error) throw created.error;
  return Number(created.data.id);
}
