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
import { searchCatalog } from "@/lib/instagram/catalog";
import { readInboundMessages } from "@/lib/instagram/payload";
import { verifyMetaSignature, verifyToken } from "@/lib/instagram/signature";
import {
  claimComment,
  claimCustomerMessage,
  finishComment,
  handoffCommentAuthor,
  loadBotPaused,
  loadCatalog,
  releaseClaim,
  saveBotTurn,
} from "@/lib/instagram/store";
import { runAiSellerTurn, STAFF_LINE } from "@/lib/instagram/seller-turn";
import { IN_STOCK_WATCHES } from "@/lib/instagram/store-facts";
import { createWatchVision, type WatchVisionMatch } from "@/lib/instagram/vision";
import { botMayReply } from "@/lib/instagram/window";
import { createSupabaseAdminClient } from "@/lib/supabase-server";
import { blankConversationContext, type ConversationContext, type MediaEvidence } from "@/lib/instagram/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function photoNote(match: WatchVisionMatch | null, catalog: Awaited<ReturnType<typeof loadCatalog>>) {
  if (!match) return { note: "Customer sent a photo. The watch was not identified; ask for the product name and do not guess.", productId: null };
  const named = match.modelId
    ? IN_STOCK_WATCHES.find((watch) => watch.id === match.modelId)?.name ?? null
    : null;
  if (named) {
    const products = searchCatalog(catalog, { query: named });
    if (products.length === 1) {
      return {
        note: `Customer photo visually suggests the catalog item ${products[0].name}. Treat this as a candidate, say it may be that item, and ask for confirmation before giving item-specific details.`,
        productId: products[0].id,
      };
    }
    return { note: `Customer photo resembles ${named}, but there is no unique match in the live catalog. Ask for the product name; do not guess.`, productId: null };
  }
  const names = (match.candidates ?? [])
    .map((id) => IN_STOCK_WATCHES.find((watch) => watch.id === id)?.name ?? null)
    .filter((name): name is string => Boolean(name));
  const candidates = names.flatMap((name) => searchCatalog(catalog, { query: name }));
  if (candidates.length === 1) {
    return { note: `Customer photo may match ${candidates[0].name} in the live catalog. Ask the customer to confirm the model.`, productId: candidates[0].id };
  }
  if (candidates.length > 1) {
    return { note: `Customer photo has multiple possible catalog matches: ${candidates.map((product) => product.name).join(", ")}. Ask which model they mean; do not choose one.`, productId: null };
  }
  if (match.otherWatch) return { note: "Customer photo may show a watch outside the catalog. Ask for the product name; do not guess.", productId: null };
  return { note: "Customer sent a photo. The watch was not identified; ask for the product name and do not guess.", productId: null };
}

function sharedPostNote(evidence: MediaEvidence[], catalog: Awaited<ReturnType<typeof loadCatalog>>) {
  const notes: string[] = [];
  const candidates = new Map<number, string>();
  for (const item of evidence) {
    if (!item.accessible) {
      item.candidateProductIds = [];
      notes.push("Shared post media could not be read. Ask the customer for a screenshot or product name; do not guess.");
      continue;
    }
    if (item.confidence < 0.55 || !item.visibleProductName) {
      item.candidateProductIds = [];
      notes.push("Shared post is not a confident unique product match. Ask the customer for the product name; do not guess.");
      continue;
    }
    const matches = searchCatalog(catalog, { query: item.visibleProductName });
    item.candidateProductIds = matches.map((product) => product.id);
    if (matches.length === 1) candidates.set(matches[0].id, matches[0].name);
    else notes.push("Shared post does not have a unique live-catalog match. Ask for the product name; do not guess.");
  }
  if (candidates.size === 1) {
    const [productId, name] = [...candidates.entries()][0];
    notes.push(`Shared post visually suggests catalog item ${name}. Treat it as a candidate and ask for confirmation before item-specific details.`);
    return { note: notes.join(" "), productId };
  }
  if (candidates.size > 1) notes.push(`Shared post has multiple catalog candidates: ${[...candidates.values()].join(", ")}. Ask which product they mean.`);
  return { note: notes.join(" "), productId: null };
}

function nextContext(
  current: ConversationContext,
  input: { text: string; intent: string; needsFollowup: boolean; evidence: MediaEvidence[]; productId: number | null },
): ConversationContext {
  return {
    ...current,
    ...(input.productId ? { currentProductId: input.productId } : {}),
    lastIntent: input.intent,
    unresolvedQuestion: input.needsFollowup ? input.text || "Зураг" : undefined,
    ...(input.evidence.length > 0 ? {
      mediaEvidence: {
        attachmentTypes: input.evidence.map((item) => item.attachmentType),
        observations: input.evidence.flatMap((item) => item.observations),
        candidateProductIds: [...new Set(input.evidence.flatMap((item) => item.candidateProductIds ?? []))],
        confidence: Math.max(...input.evidence.map((item) => item.confidence), 0),
      },
    } : {}),
  };
}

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
    let reply = "";
    const images: string[] = [];
    let intent = "availability";
    let draft = claim.draft;
    const clearDraft = false;
    let needsFollowup = !text && !imageUrl;
    const orderId: number | null = null;
    let customerName: string | null = claim.draft.customerName ?? null;
    let resultHandoff: Handoff | null = null;
    let nextConversationContext = claim.context ?? blankConversationContext();
    let evidence: MediaEvidence[] = [];
    let identifiedProductId: number | null = null;
    let note: string | null = null;
    if (text || message.attachments.length > 0) {
      const catalog = await loadCatalog(supabase);
      const ai = createShopAi();
      if (imageUrl) {
        const vision = createWatchVision();
        let match: WatchVisionMatch | null = null;
        if (vision) {
          try {
            match = await vision.identify(imageUrl);
          } catch (error) {
            console.warn("[instagram] vision failed", aiFailureLogContext(error));
          }
        }
        const photo = photoNote(match, catalog);
        note = photo.note;
        identifiedProductId = photo.productId;
        evidence.push({
          attachmentType: "image",
          accessible: Boolean(match),
          visibleWatch: Boolean(match && (match.modelId || match.otherWatch || match.candidates?.length)),
          observations: [photo.note],
          confidence: match?.confidence ?? 0,
          ...(photo.productId ? { candidateProductIds: [photo.productId] } : {}),
        });
      }
      const sharedAttachments = message.attachments.filter((item) =>
        ["share", "ig_post", "ig_reel", "reel"].includes(item.type)
      );
      if (ai && sharedAttachments.length > 0) {
        try {
          evidence = await ai.analyzeMedia(sharedAttachments, text, claim.recentTurns, claim.context);
          const post = sharedPostNote(evidence, catalog);
          note = [note, post.note].filter(Boolean).join(" ") || null;
          identifiedProductId = post.productId ?? identifiedProductId;
        } catch (error) {
          console.warn("[instagram] shared post understanding failed", aiFailureLogContext(error));
          note = [note, "Shared post could not be confidently matched to the catalog. Ask the customer for the product name; do not guess."]
            .filter(Boolean).join(" ");
        }
      }
      const result = !ai && imageUrl
        ? {
            reply: identifiedProductId
              ? `${catalog.find((product) => product.id === identifiedProductId)?.name ?? "Энэ загвар"} байж магадгүй. Зөв загвар мөн үү?`
              : "Зургийг нээж чадсангүй. Ямар загвар вэ?",
            handoff: null,
            order: null,
            intent: "pictures",
          }
        : await runAiSellerTurn({
            text,
            catalog,
            turns: claim.recentTurns,
            photoNote: note,
            context: claim.context,
            complete: ai ? (request) => ai.sellerReply(request) : null,
          });
      reply = result.reply;
      intent = result.intent;
      needsFollowup = Boolean(result.handoff);
      resultHandoff = result.handoff;
      nextConversationContext = nextContext(nextConversationContext, {
        text,
        intent,
        needsFollowup,
        evidence,
        productId: identifiedProductId,
      });
      if (result.order) {
        draft = {
          ...draft,
          ...(result.order.model ? { watchLabel: result.order.model } : {}),
          ...(result.order.phone ? { phone: result.order.phone } : {}),
          ...(result.order.address ? { address: result.order.address } : {}),
          ...(result.order.name ? { customerName: result.order.name } : {}),
        };
        customerName = result.order.name ?? customerName;
      }
    }

    if (!reply) {
      reply = STAFF_LINE;
      intent = "handoff";
      needsFollowup = true;
      resultHandoff = { reason: "unanswered", summary: text.slice(0, 300) || "хоосон" };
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
        [text, message.attachments.length > 0 ? "Зураг эсвэл shared post" : ""].filter(Boolean).join("\n"),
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
        context: nextConversationContext,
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
    const result = await runAiSellerTurn({
      text: comment.text,
      catalog,
      complete: ai ? (request) => ai.sellerReply(request) : null,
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
