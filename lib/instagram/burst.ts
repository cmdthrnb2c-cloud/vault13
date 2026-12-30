import {
  DIRECT_ADDRESS_ASK,
  ORDER_SITE_LINE,
  ORDER_WEBSITE,
  SOFT_ORDER_CTA,
} from "@/lib/instagram/faq";
import { STAFF_HANDOFF } from "@/lib/instagram/handoff";
import { normalizeGreetingForms } from "@/lib/instagram/reply-language";
import { normalizeCustomerText } from "@/lib/instagram/latin";
import type { InstagramAttachment } from "@/lib/instagram/types";

export const BURST_HOLD_MS = 3000;
export const BURST_WINDOW_MS = 15000;
export const DUPLICATE_REPLY_WINDOW_MS = 15000;

const WATCH_WORD = /rolex|omega|tissot|casio|tomi|boss|prx|submariner|datejust|gmt|pepsi|seamaster|yacht|ролекс|омега|тиссот|касио|томи|прх|субмаринер|дейтжаст|дэйтжаст/;

const DANGLING_REFERENCE = /^(?:энэ|тэр)?\s*(?:байгаа юу|энэ байгаа юу|энэ юу вэ|энэ юу|юу вэ|юу|байна уу|хэд вэ|хэд бэ|үнэ хэд вэ|үнэ хэд бэ|үнэ нь хэд вэ|үнэ нь хэд бэ|үнэ хэд|үнэ вэ|үнэ)$/;

const PRODUCT_MEDIA = new Set(["image", "share", "ig_post", "ig_reel", "reel", "ig_ad"]);

export function isProductMediaType(type: string) {
  return PRODUCT_MEDIA.has(type);
}

export function isDanglingWatchReference(text: string) {
  const normalized = normalizeCustomerText(text).replace(/\s+/g, " ").trim();
  if (!normalized || WATCH_WORD.test(normalized)) return false;
  return DANGLING_REFERENCE.test(normalized)
    || /^ene\s+ing(?:e)?j\s+(?:n\s+)?(?:baigaa?|bga)\s+yu[?! .]*$/i.test(text.trim())
    || /^энэ ингэж (?:нь |н )?байгаа юу$/.test(normalized);
}

export function shouldHoldForFollowingPhoto(text: string, attachments: Pick<InstagramAttachment, "type">[]) {
  const hasMedia = attachments.some((item) => isProductMediaType(item.type));
  return !hasMedia && isDanglingWatchReference(text);
}

function productReplyCore(reply: string) {
  return reply
    .replaceAll(SOFT_ORDER_CTA, "")
    .replaceAll(DIRECT_ADDRESS_ASK, "")
    .replaceAll(ORDER_SITE_LINE, "")
    .replaceAll(ORDER_WEBSITE, "")
    .replace(/Сайтаас ч захиалж болно:\s*/gi, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,])/g, "$1")
    .trim();
}

function productReplyKey(reply: string) {
  const core = productReplyCore(reply);
  const price = core.match(/(\d{1,3}(?:[,\s.\u00a0\u202f]\d{3})+|\d{4,})\s*₮/);
  if (!price) return null;
  const name = core.split("—")[0]?.trim().toLowerCase();
  if (!name) return null;
  return `${name}|${price[1].replace(/[^\d]/g, "")}`;
}

export function isNearDuplicateProductReply(reply: string, previous: string | null) {
  const next = reply.trim();
  const last = (previous ?? "").trim();
  if (!next || !last) return false;
  if (next === last) return true;
  const left = productReplyCore(next);
  const right = productReplyCore(last);
  if (left && left === right) return true;
  const leftKey = productReplyKey(next);
  const rightKey = productReplyKey(last);
  return Boolean(leftKey && leftKey === rightKey);
}

export function shouldSendBotReply(
  reply: string,
  lastBotReply: string | null,
  recentBotReply: string | null = null,
  lastBotReplyAt: number | string | null = null,
  now = Date.now(),
) {
  const next = reply.trim();
  if (!next) return false;
  const last = (lastBotReply ?? "").trim();
  const sentAt = typeof lastBotReplyAt === "string" ? Date.parse(lastBotReplyAt) : lastBotReplyAt;
  const withinWindow = typeof sentAt === "number"
    && Number.isFinite(sentAt)
    && now >= sentAt
    && now - sentAt <= DUPLICATE_REPLY_WINDOW_MS;
  if (last && (next === last || normalizeGreetingForms(next) === normalizeGreetingForms(last)) && withinWindow) return false;
  if (next === STAFF_HANDOFF && last === STAFF_HANDOFF) return false;
  if (recentBotReply && isNearDuplicateProductReply(next, recentBotReply)) return false;
  return true;
}

export const RECENT_IDENTICAL_REPLY_MS = 2 * 60 * 1000;

export function repeatsRecentBotReply(reply: string, recentBodies: string[]) {
  const next = reply.trim();
  if (!next) return false;
  return recentBodies.some((body) => {
    const previous = body.trim();
    return previous === next || normalizeGreetingForms(previous) === normalizeGreetingForms(next);
  });
}

export function isRealCustomerMessage(
  row: { body?: string | null; attachments?: unknown; metaMessageId?: string | null },
  recentBotBodies: string[],
  outgoingMids: ReadonlySet<string>,
) {
  const body = typeof row.body === "string" ? row.body.trim() : "";
  if (body.startsWith("[Instagram referral context]")) return false;
  if (row.metaMessageId && outgoingMids.has(row.metaMessageId)) return false;
  if (body && recentBotBodies.some((recent) => recent.trim() === body)) return false;
  if (body) return true;
  const attachments = Array.isArray(row.attachments) ? row.attachments : [];
  return attachments.some((item) => {
    if (!item || typeof item !== "object") return false;
    const attachment = item as { type?: unknown; caption?: unknown };
    if (attachment.type === "image") return true;
    const caption = typeof attachment.caption === "string" ? attachment.caption.trim() : "";
    return caption.length > 0 && (attachment.type === "share" || attachment.type === "ig_post" || attachment.type === "ig_reel" || attachment.type === "reel" || attachment.type === "ig_ad");
  });
}

export type BurstItem<T> = {
  senderId: string;
  text: string;
  hasImage: boolean;
  at: number | null;
  payload: T;
};

function withinWindow(earlier: number | null, later: number | null, windowMs: number) {
  if (earlier == null || later == null) return true;
  return later >= earlier && later - earlier <= windowMs;
}

export function mergeBurstMessages<T>(items: BurstItem<T>[], windowMs = BURST_WINDOW_MS) {
  const absorbedBy = new Map<number, number>();
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (item.hasImage || (!isDanglingWatchReference(item.text) && !isDeliveryQuestion(item.text))) continue;
    const follow = items.findIndex((other, later) =>
      later > index
      && other.senderId === item.senderId
      && other.hasImage
      && withinWindow(item.at, other.at, windowMs)
    );
    if (follow >= 0) {
      absorbedBy.set(index, follow);
      continue;
    }
    for (let earlier = index - 1; earlier >= 0; earlier -= 1) {
      const other = items[earlier];
      if (other.senderId !== item.senderId) continue;
      if (!withinWindow(other.at, item.at, windowMs)) break;
      if (other.hasImage) {
        absorbedBy.set(index, earlier);
        break;
      }
    }
  }

  return items.flatMap((item, index) => {
    if (absorbedBy.has(index)) return [];
    const lead = items.flatMap((other, earlier) =>
      earlier < index && absorbedBy.get(earlier) === index ? [other.text.trim()] : []
    );
    const trail = items.flatMap((other, later) =>
      later > index && absorbedBy.get(later) === index ? [other.text.trim()] : []
    );
    const text = [...lead, item.text.trim(), ...trail].filter(Boolean).join("\n");
    return [{ payload: item.payload, text }];
  });
}

export function isDeliveryQuestion(text: string) {
  return /^(?:хүргэлт|хүргэлттэй)(?: байгаа| байна| хийдэг| бий| үнэгүй)? (?:уу|юу|юү|ууу)$/.test(normalizeCustomerText(text));
}
