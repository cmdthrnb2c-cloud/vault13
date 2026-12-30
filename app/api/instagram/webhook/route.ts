import { after } from "next/server";
import { aiFailureLogContext, createShopAi } from "@/lib/instagram/ai";
import {
  sendInstagramReply,
  sendOwnerHandoff,
  fetchInstagramPostDetails,
  sendPrivateCommentReply,
  sendPublicCommentReply,
} from "@/lib/instagram/graph";
import { adminConversationUrl, adminInstagramUrl, handoffNotifyStatus, handoffQuestion, ownerHandoffText, replyClaimsHandoff, STAFF_HANDOFF_UNCONFIRMED, STAFF_REVIEW_LINE, type Handoff } from "@/lib/instagram/handoff";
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
  pauseConversationAfterHumanReply,
  customerImageFollowed,
  customerImagePreceded,
  discardPendingBotReply,
  earlierBotReply,
  hasCustomerMessageSinceLastBotReply,
  isRecordedOutgoingMessage,
  recentBotReplyBodies,
  recordConversationHandoff,
  recordPendingBotReply,
  releaseClaim,
  saveBotTurn,
  placeInstagramOrder,
} from "@/lib/instagram/store";
import { requestedQuantity } from "@/lib/instagram/order-review";
import {
  ORDER_ALREADY_SAVED_REPLY,
  ORDER_CHANGE_STAFF_REPLY,
  ORDER_SAVE_FAILED_REPLY,
  instagramOrderKey,
  orderReceivedReply,
  readyInstagramOrder,
  recordedOrderFollowup,
  type ReadyInstagramOrder,
} from "@/lib/instagram/auto-order";
import { ensureOpeningGreeting } from "@/lib/instagram/reply-language";
import { notifyOwner } from "@/lib/instagram/owner-alert";
import { changedOrder } from "@/lib/instagram/seller-order";
import { watchBudget } from "@/lib/instagram/watch-budget";
import { BURST_HOLD_MS, BURST_WINDOW_MS, DUPLICATE_REPLY_WINDOW_MS, RECENT_IDENTICAL_REPLY_MS, isDanglingWatchReference, isDeliveryQuestion, isProductMediaType, mergeBurstMessages, repeatsRecentBotReply, shouldHoldForFollowingPhoto, shouldSendBotReply } from "@/lib/instagram/burst";
import { ASK_WHICH_PRODUCT, asksDamagedItem, customerExplicitlyWantsStaff, isGenericAdPrompt, isUnclearCustomerMessage } from "@/lib/instagram/handoff-policy";
import { loadOwnerReplyExamples } from "@/lib/instagram/owner-examples";
import { type SellerResult, ASK_PHOTO_MODEL, catalogPriceLine, customerExplicitlyOrdering, describeCustomerPhoto, identifiedPhotoNote, photoIsIdentified, runAiSellerTurn, wantsIntroduction, STAFF_LINE } from "@/lib/instagram/seller-turn";
import { colorFollowUp, namedModelInText } from "@/lib/instagram/seller-recommend";
import { stripWebsiteLink, websiteAlreadySentToday } from "@/lib/instagram/order-site";
import { createWatchVision, type WatchVisionMatch } from "@/lib/instagram/vision";
import { botMayReply, MESSAGING_WINDOW_MS } from "@/lib/instagram/window";
import { createSupabaseAdminClient } from "@/lib/supabase-server";
import { blankConversationContext, type InstagramAttachment, type MediaEvidence } from "@/lib/instagram/types";
import { advanceConversationContext } from "@/lib/instagram/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function sharedPostNote(evidence: MediaEvidence[], catalog: Awaited<ReturnType<typeof loadCatalog>>) {
  const notes: string[] = [];
  const candidates = new Map<number, string>();
  const captionMatchedIds = new Set<number>();
  for (const item of evidence) {
    const captionClue = item.caption?.trim().slice(0, 500);
    const captionNote = captionClue
      ? `Unverified caption clue from the customer-shared post: ${JSON.stringify(captionClue)}.`
      : "";
    if (!item.accessible || item.confidence < 0.55 || !item.visibleProductName) {
      const captionMatches = captionClue ? searchCatalog(catalog, { query: captionClue }) : [];
      const line = captionClue ? catalogPriceLine(captionClue, catalog) : null;
      item.candidateProductIds = captionMatches.map((product) => product.id);
      if (line && captionMatches.length !== 1) {
        notes.push(identifiedPhotoNote(line.name));
      } else if (captionMatches.length === 1) {
        candidates.set(captionMatches[0].id, captionMatches[0].name);
        captionMatchedIds.add(captionMatches[0].id);
        notes.push(identifiedPhotoNote(captionMatches[0].name));
      } else if (captionMatches.length > 1) {
        notes.push(`The post caption could match multiple catalog items: ${captionMatches.map((product) => product.name).join(", ")}. Ask which one they mean.`);
      } else {
        notes.push([
          item.accessible ? "" : "Shared post media could not be read.",
          captionNote,
          "Use the caption as a clue; if it does not identify a unique live-catalog item, ask for the model name or a screenshot.",
        ].filter(Boolean).join(" "));
      }
      continue;
    }
    const matches = searchCatalog(catalog, { query: item.visibleProductName });
    item.candidateProductIds = matches.map((product) => product.id);
    if (matches.length === 1) candidates.set(matches[0].id, matches[0].name);
    else notes.push([captionNote, "Shared post does not have a unique live-catalog match. Ask for the product name; do not guess."].filter(Boolean).join(" "));
  }
  if (candidates.size === 1) {
    const [productId, name] = [...candidates.entries()][0];
    if (captionMatchedIds.has(productId)) {
      notes.push(`The post caption uniquely matches live catalog item ${name}; use its catalog row for requested price or availability.`);
    } else {
      notes.push(`Shared post visuals may match catalog item ${name}. Treat it as a candidate and ask the customer to confirm before item-specific details.`);
    }
    return { note: notes.join(" "), productId };
  }
  if (candidates.size > 1) notes.push(`Shared post has multiple catalog candidates: ${[...candidates.values()].join(", ")}. Ask which product they mean.`);
  return { note: notes.join(" "), productId: null };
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

  const parsedMessages = readInboundMessages(payload);
  const businessId = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID?.trim() || "";
  const ownAppId = process.env.META_APP_ID?.trim() || null;
  const businessMessages = businessId
    ? parsedMessages.filter((message) => message.senderId === businessId)
    : [];
  const humanEchoes = parsedMessages.filter((message) =>
    message.isEcho && message.senderId !== businessId && !(ownAppId && message.appId === ownAppId)
  );
  const comments = readInboundComments(payload);
  const hasInbound = parsedMessages.some((message) =>
    !message.isEcho
    && !(businessId && message.senderId === businessId)
    && !(ownAppId && message.appId === ownAppId)
  );
  if (!hasInbound && businessMessages.length === 0 && humanEchoes.length === 0 && comments.length === 0) {
    return Response.json({ ok: true });
  }

  try {
    const supabase = createSupabaseAdminClient();
    for (const echo of [...businessMessages, ...humanEchoes]) {
      await pauseConversationAfterHumanReply(supabase, {
        igUserId: echo.recipientId,
        metaMessageId: echo.mid,
        text: echo.text,
        attachments: echo.attachments,
        isEcho: echo.isEcho,
        appId: echo.appId,
        ownAppId,
      });
    }
    const queuedMessages: { message: ReturnType<typeof readInboundMessages>[number]; claim: Awaited<ReturnType<typeof claimCustomerMessage>> }[] = [];
    for (const message of parsedMessages) {
      if (message.isEcho || message.contextOnly) {
        if (message.contextOnly) {
          const claim = await claimCustomerMessage(supabase, message);
          if (!claim.duplicate) queuedMessages.push({ message, claim });
        }
        continue;
      }
      if (businessId && message.senderId === businessId) continue;
      if (ownAppId && message.appId === ownAppId) continue;
      if (await isRecordedOutgoingMessage(supabase, message.mid)) continue;
      const claim = await claimCustomerMessage(supabase, message);
      if (!claim.duplicate) queuedMessages.push({ message, claim });
    }
    const queuedComments: { comment: typeof comments[number]; duplicate: boolean; paused: boolean; noise: boolean }[] = [];
    if (comments.length > 0) {
      const paused = await loadBotPaused(supabase);
      for (const comment of comments) {
        const own = isOwnInstagramComment(comment.fromId, comment.entryId, process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID?.trim() || null);
        const noise = isNoiseComment(comment.text);
        const claim = await claimComment(supabase, {
          ...comment,
          status: own || paused || noise ? "skipped" : "processing",
        });
        queuedComments.push({ comment, duplicate: claim.duplicate, paused: own || paused, noise });
      }
    }
    if (queuedMessages.length > 0 || queuedComments.length > 0) {
      const replies = mergeBurstMessages(queuedMessages.map((item) => ({
        senderId: item.message.senderId,
        text: item.message.text,
        hasImage: item.message.attachments.some((attachment) => isProductMediaType(attachment.type)),
        at: item.message.timestamp,
        payload: item,
      })));
      after(async () => {
        for (const item of replies) {
          try {
            const message = item.text === item.payload.message.text
              ? item.payload.message
              : { ...item.payload.message, text: item.text };
            await processIncoming(supabase, message, item.payload.claim);
          } catch (error) {
            console.error("[instagram] deferred message processing failed:", error instanceof Error ? error.message : "unknown error");
          }
        }
        for (const item of queuedComments) {
          try {
            await processComment(supabase, item.comment, item);
          } catch (error) {
            console.error("[instagram] deferred comment processing failed:", error instanceof Error ? error.message : "unknown error");
          }
        }
      });
    }
  } catch (error) {
    console.error("[instagram] webhook failed:", error instanceof Error ? error.message : "unknown error");
    return new Response("Temporary failure", { status: 500 });
  }

  return Response.json({ ok: true });
}

async function customerMayReceiveReply(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  conversationId: number,
  reply: string,
  pendingId?: number,
  mediaMid?: string,
) {
  try {
    if (!(await hasCustomerMessageSinceLastBotReply(supabase, conversationId, pendingId, mediaMid))) return false;
  } catch (error) {
    console.warn("[instagram] customer reply check failed", error instanceof Error ? error.message : "error");
  }
  try {
    const recent = await recentBotReplyBodies(supabase, conversationId, RECENT_IDENTICAL_REPLY_MS);
    if (repeatsRecentBotReply(reply, recent)) return false;
  } catch (error) {
    console.warn("[instagram] recent reply check failed", error instanceof Error ? error.message : "error");
  }
  return true;
}

async function processIncoming(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  message: ReturnType<typeof readInboundMessages>[number],
  claimed?: Awaited<ReturnType<typeof claimCustomerMessage>>,
) {
  const claim = claimed ?? await claimCustomerMessage(supabase, message);
  if (message.contextOnly) return;
  if (claim.duplicate || claim.paused || claim.mode === "human") return;
  if (!botMayReply(message.timestamp ?? claim.lastCustomerMessageAt)) return;

  let submissionAttempted = false;
  try {
    const text = message.text.trim();
    if (shouldHoldForFollowingPhoto(text, message.attachments) && !message.referral?.adTitle) {
      try {
        if (await customerImagePreceded(supabase, claim.conversationId, message.mid, BURST_WINDOW_MS)) return;
      } catch (error) {
        console.warn("[instagram] burst lookup failed", error instanceof Error ? error.message : "error");
      }
      await new Promise((resolve) => setTimeout(resolve, BURST_HOLD_MS));
      try {
        if (await customerImageFollowed(supabase, claim.conversationId, message.mid)) return;
        if (await customerImagePreceded(supabase, claim.conversationId, message.mid, BURST_WINDOW_MS)) return;
      } catch (error) {
        console.warn("[instagram] burst lookup failed", error instanceof Error ? error.message : "error");
      }
    }
    const imageUrl = message.attachments.find((item) =>
      item.type === "image" && /^https:\/\/\S+$/i.test(item.url)
    )?.url ?? "";
    let reply = "";
    const images: string[] = [];
    const videos: string[] = [];
    let intent = "availability";
    const expired = claim.draft.awaiting === "details" && (
      !claim.draft.detailsStartedAt || Date.now() - claim.draft.detailsStartedAt > MESSAGING_WINDOW_MS
    );
    let draft = expired ? {} : claim.draft;
    let clearDraft = expired || (changedOrder(text) && (draft.awaiting === "details" || Boolean(claim.recentOrderId)));
    let needsFollowup = !text && !imageUrl;
    let orderId: number | null = null;
    let pendingOrder: ReadyInstagramOrder | null = null;
    let customerName: string | null = claim.draft.customerName ?? null;
    let resultHandoff: Handoff | null = null;
    let nextConversationContext = claim.context ?? blankConversationContext();
    const damageTurn = asksDamagedItem(text) || nextConversationContext.confirmed.damagePhotoAsked === 1;
    let evidence: MediaEvidence[] = [];
    let identifiedProductId: number | null = null;
    let photoProductId: number | null = null;
    let note: string | null = null;
    if (message.referral) {
      const parts = [message.referral.source, message.referral.type].filter(Boolean);
      const details = [message.referral.adTitle, message.referral.postId, message.referral.linkUrl].filter(Boolean);
      note = `Customer opened this conversation from an Instagram referral${parts.length ? ` (${parts.join(", ")})` : ""}.${details.length ? ` Ad context (unverified): ${JSON.stringify(details.join(" | "))}.` : ""} Use these as clues and match any product name against the live catalog.`;
    }
    if (text || message.attachments.length > 0 || message.referral) {
      const catalog = await loadCatalog(supabase);
      const ai = createShopAi();
      if (imageUrl && damageTurn) {
        note = "Customer sent a photo after reporting a damaged or broken item. Do not identify, price, or describe this photo as a catalog watch.";
      } else if (imageUrl) {
        const vision = createWatchVision();
        let match: WatchVisionMatch | null = null;
        if (vision) {
          try {
            match = await vision.identify(imageUrl);
          } catch (error) {
            console.warn("[instagram] vision failed", aiFailureLogContext(error));
          }
        }
        const photo = describeCustomerPhoto(match, catalog);
        note = photo.note;
        identifiedProductId = photo.productId;
        photoProductId = photo.identified ? photo.productId : null;
        evidence.push({
          attachmentType: "image",
          accessible: Boolean(match),
          visibleWatch: Boolean(match && (match.modelId || match.otherWatch || match.candidates?.length)),
          observations: [photo.note],
          confidence: match?.confidence ?? 0,
          ...(photo.productId ? { candidateProductIds: [photo.productId] } : {}),
        });
      }
      const adAttachment: InstagramAttachment[] = message.referral?.adImageUrl && !watchBudget(text)
        ? [{
          type: "ig_ad",
          url: message.referral.adImageUrl,
          ...(message.referral.adTitle ? { caption: message.referral.adTitle } : {}),
          ...(message.referral.postId ? { mediaId: message.referral.postId } : {}),
        }]
        : [];
      const sharedAttachments = [...message.attachments, ...adAttachment].filter((item) =>
        ["share", "ig_post", "ig_reel", "reel", "ig_ad", "ig_story"].includes(item.type)
      );
      const storyMentions = message.attachments.filter((item) => ["story_mention", "ig_story"].includes(item.type));
      if (storyMentions.length > 0) {
        const storyText = storyMentions.map((item) => item.caption?.trim()).filter(Boolean).join(" ").slice(0, 500);
        note = [note, `Customer mentioned the shop in an Instagram story.${storyText ? ` Story text (unverified): ${JSON.stringify(storyText)}.` : ""} Ask what product they mean if unclear.`]
          .filter(Boolean).join(" ");
      }
      const caption = sharedAttachments.length === 1 ? sharedAttachments[0].caption
        : !message.attachments.length && isDeliveryQuestion(text) ? claim.previousPostCaption : undefined;
      const captionLine = caption ? catalogPriceLine(caption.slice(0, 500), catalog) : null;
      if (captionLine && (!text || isDeliveryQuestion(text) || isDanglingWatchReference(text))) {
        note = identifiedPhotoNote(captionLine.name);
        const matches = searchCatalog(catalog, { query: captionLine.name });
        if (matches.length === 1) identifiedProductId = matches[0].id;
        // Allow a separate delivery question to take priority over a bare post.
        if (!text && sharedAttachments[0]?.type === "ig_post") {
          await new Promise(resolve => setTimeout(resolve, 5000));
        }
      } else if (sharedAttachments.length > 0) {
        try {
          const enrichedAttachments = await Promise.all(sharedAttachments.map((item) =>
            ["share", "ig_post", "ig_reel", "reel"].includes(item.type)
              ? fetchInstagramPostDetails(item)
              : item
          ));
          const postEvidence = ai
            ? await ai.analyzeMedia(enrichedAttachments, text, claim.recentTurns, claim.context)
            : enrichedAttachments.map((attachment) => ({
                attachmentType: attachment.type,
                accessible: false,
                visibleWatch: false,
                observations: [],
                confidence: 0,
                intent: "unknown" as const,
                ...(attachment.caption ? { caption: attachment.caption } : {}),
                ...(attachment.permalink ? { permalink: attachment.permalink } : {}),
                ...(attachment.mediaId ? { mediaId: attachment.mediaId } : {}),
              }));
          evidence = [...evidence, ...postEvidence];
          const post = sharedPostNote(postEvidence, catalog);
          note = [note, post.note].filter(Boolean).join(" ") || null;
          identifiedProductId = post.productId ?? identifiedProductId;
          const captionClue = enrichedAttachments.map((item) => item.caption?.trim()).filter(Boolean).join(" ");
          const line = captionClue ? catalogPriceLine(captionClue, catalog) : null;
          if (line && !photoIsIdentified(note)) {
            note = [note, identifiedPhotoNote(line.name)].filter(Boolean).join(" ");
          }
        } catch (error) {
          console.warn("[instagram] shared post understanding failed", aiFailureLogContext(error));
          const captions = sharedAttachments.map((item) => item.caption?.trim()).filter(Boolean).join(" ").slice(0, 500);
          const line = captions ? catalogPriceLine(captions, catalog) : null;
          const captionMatches = captions ? searchCatalog(catalog, { query: captions }) : [];
          const captionMatch = captionMatches.length === 1 ? captionMatches[0] : null;
          if (captionMatch) identifiedProductId = captionMatch.id;
          note = [note,
            line
              ? identifiedPhotoNote(line.name)
              : captions ? `Unverified customer-shared post caption: ${JSON.stringify(captions)}.` : "",
            line ? "" : "Shared post could not be confidently matched to the catalog. Ask one focused question if the customer has not identified it."]
            .filter(Boolean).join(" ");
        }
      }
      const adTitle = message.referral?.adTitle?.trim() ?? "";
      if (adTitle && !photoIsIdentified(note)) {
        const line = catalogPriceLine(adTitle, catalog);
        if (line) note = [note, identifiedPhotoNote(line.name)].filter(Boolean).join(" ");
      }
      if (!sharedAttachments.length && !photoIsIdentified(note) && (!text || isDanglingWatchReference(text))) {
        const colorHit = !namedModelInText(text)
          ? colorFollowUp({ text, catalog, turns: claim.recentTurns, context: claim.context })
          : null;
        if (colorHit?.product && colorHit.inStock) {
          note = [note, identifiedPhotoNote(colorHit.product.name)].filter(Boolean).join(" ");
          identifiedProductId = colorHit.product.id;
        } else if (!colorHit) {
          const remembered = catalog.find(p => p.id === claim.context?.currentProductId)?.name;
          const customerHistory = claim.recentTurns.filter((turn) => turn.role === "customer").map((turn) => turn.text).join("\n");
          const line = catalogPriceLine([remembered, customerHistory, adTitle].filter(Boolean).join("\n"), catalog);
          if (line && catalog.filter((product) => product.name === line.name).length === 1) {
            note = [note, identifiedPhotoNote(line.name)].filter(Boolean).join(" ");
          }
        }
      }
      const ownerExamples = await loadOwnerReplyExamples(supabase);
      const websiteSentToday = claim.websiteLinkSentToday === true
        || websiteAlreadySentToday(claim.recentTurns);
      const result: SellerResult = !damageTurn && !ai && imageUrl && !photoIsIdentified(note) && wantsIntroduction(text)
        ? {
            reply: ASK_PHOTO_MODEL,
            context: { ...nextConversationContext, currentProductId: undefined, selectedColor: undefined },
            handoff: null,
            order: null,
            intent: "availability",
          }
        : await runAiSellerTurn({
            text,
            catalog,
            turns: claim.recentTurns,
            sharedPost: sharedAttachments.length > 0,
            photoNote: note,
            context: claim.context,
            draft,
            newMedia: Boolean(imageUrl || sharedAttachments.length || message.referral),
            ownerExamples,
            complete: ai ? (request) => ai.sellerReply(request) : null,
            websiteAlreadySentToday: websiteSentToday,
          });
      if (result.skipSend) return;
      if (websiteSentToday) {
        const stripped = stripWebsiteLink(result.reply);
        reply = stripped || result.reply.replace(/https?:\/\/(?:www\.)?vault13-six\.vercel\.app\S*/gi, "").replace(/\s{2,}/g, " ").trim();
      } else {
        reply = result.reply;
      }
      if (result.media) {
        images.push(...result.media.images);
        videos.push(...result.media.videos);
      }
      intent = result.intent;
      needsFollowup = Boolean(result.handoff);
      resultHandoff = result.handoff;
      nextConversationContext = advanceConversationContext(result.context ?? nextConversationContext, {
        text,
        intent,
        needsFollowup,
        evidence,
        productId: result.context ? result.context.currentProductId ?? null : identifiedProductId,
        rememberProduct: identifiedProductId != null && (identifiedProductId === photoProductId || Boolean(captionLine)),
      });
      if (result.handoff?.reason === "manual_order") delete nextConversationContext.unresolvedQuestion;
      if (draft.awaiting === "details" && draft.productId !== nextConversationContext.currentProductId) clearDraft = true;
      if (result.order) {
        clearDraft = false;
        draft = {
          productId: nextConversationContext.currentProductId,
          color: result.order.color,
          quantity: draft.awaiting === "details" && draft.productId === nextConversationContext.currentProductId
            ? draft.quantity ?? 1 : requestedQuantity(text, claim.recentTurns),
          ...(result.handoff ? {} : { awaiting: "details" as const, detailsStartedAt: draft.detailsStartedAt ?? Date.now() }),
          ...(result.order.model ? { watchLabel: result.order.model } : {}),
          ...(result.order.phone ? { phone: result.order.phone } : {}),
          ...(result.order.address ? { address: result.order.address } : {}),
          ...(result.order.name ? { customerName: result.order.name } : {}),
        };
        customerName = result.order.name ?? customerName;
        const followup = recordedOrderFollowup({
          recentOrderId: claim.recentOrderId,
          recordedProductId: claim.context?.currentProductId ?? draft.productId,
          text,
          nextProductId: nextConversationContext.currentProductId,
        });
        if (followup === "staff") {
          reply = ensureOpeningGreeting(ORDER_CHANGE_STAFF_REPLY, "mn", claim.recentTurns);
          resultHandoff = { reason: "manual_order", summary: text.slice(0, 300) };
          needsFollowup = true;
          intent = "handoff";
          pendingOrder = null;
        } else if (followup === "already") {
          reply = ensureOpeningGreeting(ORDER_ALREADY_SAVED_REPLY, "mn", claim.recentTurns);
          resultHandoff = { reason: "manual_order", summary: "Захиалга #" + claim.recentOrderId + " бүртгэгдсэн." };
          needsFollowup = true;
          intent = "order_saved";
          orderId = claim.recentOrderId;
        } else if (result.order.phone && result.order.address) {
          pendingOrder = readyInstagramOrder({
            draft,
            order: result.order,
            catalog,
            context: nextConversationContext,
            text,
            turns: claim.recentTurns,
            customerName,
          });
          if (!pendingOrder) {
            reply = ensureOpeningGreeting("Хүсэлтийг авлаа. Ажилтан мэдээллийг шалгаж, тантай холбогдоно. Захиалга хараахан бүртгэгдээгүй байна.", "mn", claim.recentTurns);
            resultHandoff = { reason: "manual_order", summary: result.handoff?.summary ?? text.slice(0, 300) };
            needsFollowup = true;
            intent = "handoff";
          }
        }
      }
    }

    if (claim.recentOrderId && changedOrder(text) && !pendingOrder) {
      reply = ensureOpeningGreeting(ORDER_CHANGE_STAFF_REPLY, "mn", claim.recentTurns);
      resultHandoff = { reason: "manual_order", summary: text.slice(0, 300) };
      needsFollowup = true;
      intent = "handoff";
      clearDraft = true;
    } else if (
      claim.recentOrderId
      && claim.context?.currentProductId
      && nextConversationContext.currentProductId
      && claim.context.currentProductId !== nextConversationContext.currentProductId
    ) {
      reply = ensureOpeningGreeting(ORDER_CHANGE_STAFF_REPLY, "mn", claim.recentTurns);
      resultHandoff = { reason: "manual_order", summary: text.slice(0, 300) };
      needsFollowup = true;
      intent = "handoff";
      pendingOrder = null;
    }

    if (pendingOrder) {
      submissionAttempted = true;
      let placed: Awaited<ReturnType<typeof placeInstagramOrder>> | null = null;
      try {
        placed = await placeInstagramOrder(supabase, {
          conversationId: claim.conversationId,
          order: {
            idempotencyKey: instagramOrderKey(
              claim.conversationId,
              pendingOrder.productId,
              pendingOrder.phone,
              pendingOrder.address,
            ),
            customerName: pendingOrder.customerName,
            customerPhone: pendingOrder.phone,
            customerAddress: pendingOrder.address,
            notes: "",
            items: [{
              id: pendingOrder.productId,
              quantity: pendingOrder.quantity,
              ...(pendingOrder.color ? { variantColor: pendingOrder.color } : {}),
              ...(pendingOrder.size ? { variantSize: pendingOrder.size } : {}),
            }],
          },
        });
      } catch (error) {
        console.error("[instagram] order save failed:", error instanceof Error ? error.message : "unknown error");
        placed = { ok: false, error: "Захиалга хадгалаагүй." };
      }
      if (placed?.ok) {
        orderId = placed.id;
        intent = "order_saved";
        clearDraft = true;
        reply = ensureOpeningGreeting(orderReceivedReply(placed.id, pendingOrder.model, placed.total), "mn", claim.recentTurns);
        resultHandoff = { reason: "manual_order", summary: "Захиалга #" + placed.id + " бүртгэгдсэн. Хүргэлтийг зохицуулна уу." };
        needsFollowup = true;
      } else {
        intent = "handoff";
        reply = ORDER_SAVE_FAILED_REPLY;
        resultHandoff = { reason: "unanswered", summary: reply };
        needsFollowup = true;
        orderId = null;
      }
      nextConversationContext = { ...nextConversationContext, lastIntent: intent };
    }

    if (!reply) {
      const unclear = !customerExplicitlyWantsStaff(text)
        && (isGenericAdPrompt(text) || isUnclearCustomerMessage(text) || !text);
      if (unclear) {
        reply = ASK_WHICH_PRODUCT;
        intent = "unknown";
        needsFollowup = false;
        resultHandoff = null;
      } else {
        reply = STAFF_LINE;
        intent = "handoff";
        needsFollowup = true;
        resultHandoff = { reason: "unanswered", summary: text.slice(0, 300) || "хоосон" };
      }
    }

    if (resultHandoff && reply.includes(STAFF_LINE)) {
      // Notification delivery is not yet known when the customer sees this.
      reply = reply.replace(STAFF_LINE, STAFF_REVIEW_LINE);
    }
    if (replyClaimsHandoff(reply)) {
      try {
        const question = resultHandoff
          ? handoffQuestion(resultHandoff, text || "хоосон")
          : (text.slice(0, 300) || "хоосон");
        const notice = ownerHandoffText({
          customerLabel: customerName ? `${customerName} (${message.senderId})` : message.senderId,
          question,
          reason: resultHandoff?.reason ?? "unanswered",
          adminUrl: adminConversationUrl(claim.conversationId),
        });
        const ownerSent = await notifyOwner(notice, claim.conversationId, message.mid, resultHandoff?.reason ?? "unanswered");
        if (!ownerSent.ok) console.error("[instagram] owner handoff was not delivered:", ownerSent.error);
        const noticeStatus = handoffNotifyStatus(ownerSent);
        await recordConversationHandoff(supabase, {
          conversationId: claim.conversationId,
          reason: resultHandoff?.reason ?? "unanswered",
          question,
          notifyStatus: noticeStatus.notifyStatus,
          notifyError: noticeStatus.notifyError,
        });
      } catch (error) {
        console.error("[instagram] handoff was not recorded:", error instanceof Error ? error.message : "unknown error");
        reply = reply.replaceAll(STAFF_LINE, STAFF_HANDOFF_UNCONFIRMED);
        if (replyClaimsHandoff(reply)) reply = STAFF_HANDOFF_UNCONFIRMED;
      }
    }
    if (!(await customerMayReceiveReply(supabase, claim.conversationId, reply, undefined, !text ? message.mid : undefined))) return;
    if (!shouldSendBotReply(reply, claim.lastBotReply, null, claim.lastBotReplyAt)) return;

    const pendingMessageId = await recordPendingBotReply(supabase, {
      conversationId: claim.conversationId,
      reply,
      intent,
    });
    let recentReply: string | null = null;
    if (!customerExplicitlyOrdering(text, claim.recentTurns)) {
      try {
        recentReply = await earlierBotReply(
          supabase,
          claim.conversationId,
          pendingMessageId,
          DUPLICATE_REPLY_WINDOW_MS,
        );
      } catch (error) {
        console.warn("[instagram] duplicate reply lookup failed", error instanceof Error ? error.message : "error");
      }
    }
    if (!(await customerMayReceiveReply(supabase, claim.conversationId, reply, pendingMessageId, !text ? message.mid : undefined))) {
      try {
        await discardPendingBotReply(supabase, pendingMessageId);
      } catch (error) {
        console.warn("[instagram] duplicate reply was not discarded", error instanceof Error ? error.message : "error");
      }
      return;
    }
    if (!shouldSendBotReply(reply, claim.lastBotReply, recentReply, claim.lastBotReplyAt)) {
      try {
        await discardPendingBotReply(supabase, pendingMessageId);
      } catch (error) {
        console.warn("[instagram] duplicate reply was not discarded", error instanceof Error ? error.message : "error");
      }
      return;
    }

    const sent = await sendInstagramReply({
      recipientId: message.senderId,
      text: reply,
      imageUrls: images,
      ...(videos.length ? { videoUrls: videos } : {}),
      humanAgent: false,
    }).catch(() => ({ ok: false as const, error: "Instagram хариу илгээхэд алдаа гарлаа." }));

    if (!sent.ok && intent === "order_saved" && !orderId) clearDraft = true;
    const missedAlert = null;
    const mediaFailed = sent.ok && Boolean(sent.mediaError);
    if (mediaFailed || (!sent.ok && !resultHandoff)) {
      resultHandoff = { reason: "unanswered", summary: text };
      intent = "handoff";
    }
    let handoff: {
      reason: string;
      question: string;
      notifyStatus: "sent" | "failed" | "skipped";
      notifyError: string | null;
    } | null = missedAlert;

    if (resultHandoff) {
      const question = handoffQuestion(
        resultHandoff,
        [
          orderId ? "Захиалга #" + orderId + " бүртгэгдсэн. Хүргэлтийг зохицуулна уу." : "",
          pendingOrder && !orderId ? reply : "",
          mediaFailed ? "Зураг эсвэл бичлэг илгээгдсэнгүй." : !sent.ok ? "Хариу илгээгдсэнгүй." : "",
          text,
          message.attachments.length > 0 ? "Зураг эсвэл shared post" : "",
        ].filter(Boolean).join("\n"),
      );
      const notice = ownerHandoffText({
        customerLabel: customerName ? `${customerName} (${message.senderId})` : message.senderId,
        question,
        reason: resultHandoff.reason,
        adminUrl: adminConversationUrl(claim.conversationId),
      });
      const ownerSent = await notifyOwner(notice, claim.conversationId, message.mid, resultHandoff.reason);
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
        images: sent.ok ? images : [],
        deliveredMedia: sent.ok ? sent.deliveredMedia : [],
        intent,
        needsFollowup: needsFollowup || claim.handedOff || !sent.ok || Boolean(handoff),
        orderId,
        sendStatus: sent.ok ? "sent" : "failed",
        handoff,
        metaMessageId: sent.ok ? sent.messageId : null,
        pendingMessageId,
        context: sent.ok ? nextConversationContext : claim.context,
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
    if (!submissionAttempted) await releaseClaim(supabase, message.mid);
    throw error;
  }
}

async function processComment(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  comment: ReturnType<typeof readInboundComments>[number],
  prepared?: { duplicate: boolean; paused: boolean; noise: boolean },
) {
  const businessId = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID?.trim() || null;
  if (isOwnInstagramComment(comment.fromId, comment.entryId, businessId)) return;

  const paused = prepared?.paused ?? await loadBotPaused(supabase);
  const noise = prepared?.noise ?? isNoiseComment(comment.text);
  const claim = prepared ?? await claimComment(supabase, {
    ...comment,
    status: paused || noise ? "skipped" : "processing",
  });
  if (claim.duplicate || paused || noise) return;

  try {
    const catalog = await loadCatalog(supabase);
    const ai = createShopAi();
    const ownerExamples = await loadOwnerReplyExamples(supabase);
    const result = await runAiSellerTurn({
      text: comment.text,
      catalog,
      ownerExamples,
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
