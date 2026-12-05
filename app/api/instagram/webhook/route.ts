import { createShopAi } from "@/lib/instagram/ai";
import { botMayReply } from "@/lib/instagram/window";
import { sendInstagramReply } from "@/lib/instagram/graph";
import { readInboundMessages } from "@/lib/instagram/payload";
import { verifyMetaSignature, verifyToken } from "@/lib/instagram/signature";
import {
  claimCustomerMessage,
  loadCatalog,
  placeInstagramOrder,
  releaseClaim,
  saveBotTurn,
} from "@/lib/instagram/store";
import { runCustomerTurn } from "@/lib/instagram/turn";
import { createSupabaseAdminClient } from "@/lib/supabase-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const IMAGE_ONLY_REPLY = "Зургийг хүлээж авлаа. Ямар бараа болохыг нэрээр нь бичээрэй. Би үнэ, өнгө, размер, үлдэгдлийг каталогоос харна.";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  const expected = process.env.INSTAGRAM_VERIFY_TOKEN ?? "";

  if (mode === "subscribe" && challenge && verifyToken(token, expected)) {
    return new Response(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  return new Response("Forbidden", { status: 403 });
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (rawBody.length > 1_000_000) {
    return new Response("Payload too large", { status: 413 });
  }

  const appSecret = process.env.META_APP_SECRET ?? "";
  if (!verifyMetaSignature(rawBody, request.headers.get("x-hub-signature-256"), appSecret)) {
    return new Response("Invalid signature", { status: 403 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody) as unknown;
  } catch {
    return new Response("Bad payload", { status: 400 });
  }

  const messages = readInboundMessages(payload);
  if (messages.length === 0) return Response.json({ ok: true });

  try {
    const supabase = createSupabaseAdminClient();
    for (const message of messages) {
      await processIncoming(supabase, message);
    }
  } catch (error) {
    console.error(
      "[instagram] webhook failed:",
      error instanceof Error ? error.message : "unknown error"
    );
    return new Response("Temporary failure", { status: 500 });
  }

  return Response.json({ ok: true });
}

async function processIncoming(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  message: ReturnType<typeof readInboundMessages>[number]
) {
  const claim = await claimCustomerMessage(supabase, message);
  if (claim.duplicate || claim.paused || claim.mode === "human") return;

  const windowOpen = botMayReply(message.timestamp ?? claim.lastCustomerMessageAt);
  if (!windowOpen) return;

  try {
    const text = message.text.trim();
    let reply = IMAGE_ONLY_REPLY;
    let images: string[] = [];
    let intent = "pictures";
    let draft = claim.draft;
    let clearDraft = false;
    let needsFollowup = false;
    let orderId: number | null = null;
    let customerName: string | null = claim.draft.customerName ?? null;

    if (text) {
      const catalog = await loadCatalog(supabase);
      const ai = createShopAi();
      const result = await runCustomerTurn({
        text,
        draft: claim.draft,
        catalog,
        recentOrderId: claim.recentOrderId,
        placeOrder: (order) => placeInstagramOrder(supabase, {
          conversationId: claim.conversationId,
          igUserId: message.senderId,
          order,
        }),
        interpret: ai
          ? (value, currentDraft, products) => ai.extractSlots(value, currentDraft, products)
          : undefined,
        polish: ai ? (value) => ai.polish(value) : undefined,
      });
      reply = result.reply;
      images = result.images;
      intent = result.intent;
      draft = result.draft;
      clearDraft = result.clearDraft;
      needsFollowup = result.needsFollowup;
      orderId = result.orderId;
      customerName = result.order?.customerName ?? result.draft.customerName ?? customerName;
    } else {
      needsFollowup = message.attachments.length === 0;
    }

    const sent = await sendInstagramReply({
      recipientId: message.senderId,
      text: reply,
      imageUrls: images,
      humanAgent: false,
    });

    await saveBotTurn(supabase, {
      conversationId: claim.conversationId,
      draft,
      clearDraft,
      customerName,
      reply,
      images,
      intent,
      needsFollowup: needsFollowup || !sent.ok,
      orderId,
      sendStatus: sent.ok ? "sent" : "failed",
    });
  } catch (error) {
    await releaseClaim(supabase, message.mid);
    throw error;
  }
}
