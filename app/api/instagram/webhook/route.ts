import { aiFailureLogContext, createShopAi } from "@/lib/instagram/ai";
import {
  sendInstagramReply,
  sendOwnerHandoff,
  sendPrivateCommentReply,
  sendPublicCommentReply,
} from "@/lib/instagram/graph";
import { adminConversationUrl, adminInstagramUrl, handoffNotifyStatus, handoffQuestion, ownerHandoffText, type Handoff } from "@/lib/instagram/handoff";
import {
  buildPublicCommentReply,
  isNoiseComment,
  isOwnInstagramComment,
  publicPricesEnabled,
  readInboundComments,
} from "@/lib/instagram/comments";
import { readInboundMessages } from "@/lib/instagram/payload";
import { verifyMetaSignature, verifyToken } from "@/lib/instagram/signature";
import {
  claimComment,
  claimCustomerMessage,
  findOutgoingProductId,
  finishComment,
  handoffCommentAuthor,
  loadBotPaused,
  loadCatalog,
  placeInstagramOrder,
  releaseClaim,
  saveBotTurn,
} from "@/lib/instagram/store";
import { PHOTO_CLARIFY_REPLY, planWatchPhoto } from "@/lib/instagram/plan";
import { runCustomerTurn } from "@/lib/instagram/turn";
import { createWatchVision } from "@/lib/instagram/vision";
import { botMayReply } from "@/lib/instagram/window";
import { createSupabaseAdminClient } from "@/lib/supabase-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const IMAGE_ONLY_REPLY = "Зургийг хүлээж авлаа. Ямар бараа болохыг нэрээр нь бичээрэй. Би үнэ, өнгө, размер, үлдэгдлийг каталогоос харна.";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  if (mode === "subscribe" && challenge && verifyToken(token, process.env.INSTAGRAM_VERIFY_TOKEN ?? "")) {
    return new Response(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  return new Response("Forbidden", { status: 403 });
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (rawBody.length > 1_000_000) return new Response("Payload too large", { status: 413 });
  if (!verifyMetaSignature(rawBody, request.headers.get("x-hub-signature-256"), process.env.META_APP_SECRET ?? "")) {
    return new Response("Invalid signature", { status: 403 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody) as unknown;
  } catch {
    return new Response("Bad payload", { status: 400 });
  }

  const messages = readInboundMessages(payload);
  const comments = readInboundComments(payload);
  if (messages.length === 0 && comments.length === 0) return Response.json({ ok: true });

  try {
    const supabase = createSupabaseAdminClient();
    for (const message of messages) await processIncoming(supabase, message);
    for (const comment of comments) await processComment(supabase, comment);
  } catch (error) {
    console.error("[instagram] webhook failed:", error instanceof Error ? error.message : "unknown error");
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
  if (!botMayReply(message.timestamp ?? claim.lastCustomerMessageAt)) return;

  try {
    const text = message.text.trim();
    const imageUrl = message.attachments.find((item) =>
      item.type === "image" && /^https:\/\/\S+$/i.test(item.url)
    )?.url ?? "";
    const draftBusy = Boolean(claim.draft.awaiting && claim.draft.awaiting !== "product");
    let reply = IMAGE_ONLY_REPLY;
    let images: string[] = [];
    let intent = "pictures";
    let draft = claim.draft;
    let clearDraft = false;
    let needsFollowup = !text && message.attachments.length === 0;
    let orderId: number | null = null;
    let customerName: string | null = claim.draft.customerName ?? null;
    let resultHandoff: Handoff | null = null;
    let handled = false;

    if (imageUrl && !draftBusy) {
      const catalog = await loadCatalog(supabase);
      const vision = createWatchVision();
      let match = null;
      if (vision) {
        try {
          match = await vision.identify(imageUrl);
        } catch (error) {
          console.warn("[instagram] vision failed", aiFailureLogContext(error));
        }
      }
      const photo = planWatchPhoto({ match, catalog, draft: claim.draft });
      const deferToText = Boolean(text) && photo.reply === PHOTO_CLARIFY_REPLY && !photo.handoff;
      if (!deferToText) {
        reply = photo.reply;
        images = photo.images;
        intent = photo.intent;
        draft = photo.draft;
        clearDraft = photo.clearDraft;
        needsFollowup = photo.needsFollowup;
        resultHandoff = photo.handoff;
        handled = true;
      }
    }

    if (!handled && text) {
      const catalog = await loadCatalog(supabase);
      const repliedProductId = message.replyToMid
        ? await findOutgoingProductId(supabase, message.replyToMid)
        : null;
      const ai = createShopAi();
      const result = await runCustomerTurn({
        text,
        draft: claim.draft,
        catalog,
        recentOrderId: claim.recentOrderId,
        lastReply: claim.lastBotReply,
        alreadyHandedOff: claim.handedOff,
        recentTurns: claim.recentTurns,
        contextProductId: repliedProductId,
        placeOrder: (order) => placeInstagramOrder(supabase, {
          conversationId: claim.conversationId,
          order,
        }),
        interpret: ai
          ? (value, currentDraft, products, turns) => ai.extractSlots(value, currentDraft, products, turns)
          : undefined,
        compose: ai
          ? (request) => ai.composeReply(request)
          : undefined,
        polish: ai ? (reply) => ai.polishReply(reply) : undefined,
      });
      reply = result.reply;
      images = result.images;
      intent = result.intent;
      draft = result.draft;
      clearDraft = result.clearDraft;
      needsFollowup = result.needsFollowup;
      orderId = result.orderId;
      customerName = result.order?.customerName ?? result.draft.customerName ?? customerName;
      resultHandoff = result.handoff;
      if (result.skipSend) return;
    }

    const sent = await sendInstagramReply({
      recipientId: message.senderId,
      text: reply,
      imageUrls: images,
      humanAgent: false,
    });

    let handoff: {
      reason: string;
      question: string;
      notifyStatus: "sent" | "failed" | "skipped";
      notifyError: string | null;
    } | null = null;

    if (resultHandoff) {
      const question = handoffQuestion(
        resultHandoff,
        [text, imageUrl ? "Зураг" : ""].filter(Boolean).join("\n"),
      );
      const notice = ownerHandoffText({
        customerLabel: customerName ? `${customerName} (${message.senderId})` : message.senderId,
        question,
        reason: resultHandoff.reason,
        adminUrl: adminConversationUrl(claim.conversationId),
      });
      const ownerSent = await sendOwnerHandoff(notice);
      if (!ownerSent.ok) {
        console.error("[instagram] owner handoff was not delivered:", ownerSent.error);
      }
      const noticeStatus = handoffNotifyStatus(ownerSent);
      handoff = {
        reason: resultHandoff.reason,
        question,
        notifyStatus: noticeStatus.notifyStatus,
        notifyError: noticeStatus.notifyError,
      };
    }

    try {
      await saveBotTurn(supabase, {
        conversationId: claim.conversationId,
        draft,
        clearDraft,
        customerName,
        reply,
        images,
        intent,
        needsFollowup: needsFollowup || !sent.ok || Boolean(handoff),
        orderId,
        sendStatus: sent.ok ? "sent" : "failed",
        handoff,
        metaMessageId: sent.ok ? sent.messageId : null,
      });
    } catch (error) {
      if (sent.ok) {
        console.error(
          "[instagram] reply was sent but the turn was not saved:",
          error instanceof Error ? error.message : "unknown error"
        );
        return;
      }
      throw error;
    }
  } catch (error) {
    await releaseClaim(supabase, message.mid);
    throw error;
  }
}

async function processComment(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  comment: ReturnType<typeof readInboundComments>[number]
) {
  const businessId = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID?.trim() || null;
  if (isOwnInstagramComment(comment.fromId, comment.entryId, businessId)) return;

  const paused = await loadBotPaused(supabase);
  const noise = isNoiseComment(comment.text);
  const claim = await claimComment(supabase, {
    ...comment,
    status: paused || noise ? "skipped" : "processing",
  });
  if (claim.duplicate || paused || noise) return;

  try {
    const catalog = await loadCatalog(supabase);
    const ai = createShopAi();
    const result = await runCustomerTurn({
      text: comment.text,
      draft: {},
      catalog,
      placeOrder: async () => ({
        ok: false,
        error: "Сэтгэгдлээс захиалга нээхгүй. Дэлгэрэнгүйг хувийн захидлаар үргэлжлүүлнэ.",
      }),
      interpret: ai
        ? (value, currentDraft, products, turns) =>
            ai.extractSlots(value, currentDraft, products, turns)
        : undefined,
      compose: ai
        ? (request) => ai.composeReply(request)
        : undefined,
      polish: ai ? (reply) => ai.polishReply(reply) : undefined,
    });
    const publicReply = buildPublicCommentReply(result.reply, publicPricesEnabled());
    const publicSent = await sendPublicCommentReply(comment.commentId, publicReply);
    const privateSent = await sendPrivateCommentReply(comment.commentId, result.reply);
    const delivered = publicSent.ok && privateSent.ok;

    if (result.handoff) {
      const notice = ownerHandoffText({
        customerLabel: comment.username ? `@${comment.username} (${comment.fromId})` : comment.fromId,
        question: handoffQuestion(result.handoff, comment.text),
        reason: result.handoff.reason,
        adminUrl: adminInstagramUrl(),
        postUrl: comment.permalink,
      });
      const ownerSent = await sendOwnerHandoff(notice);
      if (!ownerSent.ok) console.error("[instagram] comment handoff was not delivered:", ownerSent.error);
      const noticeStatus = handoffNotifyStatus(ownerSent);
      await handoffCommentAuthor(supabase, {
        fromId: comment.fromId,
        username: comment.username,
        question: comment.text,
        reason: result.handoff.reason,
        notifyStatus: noticeStatus.notifyStatus,
        notifyError: noticeStatus.notifyError,
      });
    }

    await finishComment(supabase, comment.commentId, {
      status: result.handoff ? "handed_off" : delivered ? "replied" : "failed",
      replyText: result.reply,
      publicReply,
      handoffReason: result.handoff?.reason ?? null,
    });
  } catch (error) {
    console.error("[instagram] comment reply failed:", error instanceof Error ? error.message : "unknown error");
    await finishComment(supabase, comment.commentId, { status: "failed" });
  }
}
