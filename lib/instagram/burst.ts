import { STAFF_HANDOFF } from "@/lib/instagram/handoff";
import { normalizeCustomerText } from "@/lib/instagram/latin";
import type { InstagramAttachment } from "@/lib/instagram/types";

export const BURST_HOLD_MS = 3000;
export const BURST_WINDOW_MS = 8000;

const WATCH_WORD = /rolex|omega|tissot|casio|tomi|boss|prx|submariner|datejust|gmt|pepsi|seamaster|yacht|ролекс|омега|тиссот|касио|томи|прх|субмаринер|дейтжаст|дэйтжаст/;

export function isDanglingWatchReference(text: string) {
  const normalized = normalizeCustomerText(text).replace(/\s+/g, " ").trim();
  if (!normalized || WATCH_WORD.test(normalized)) return false;
  return /^(энэ|тэр)?\s*(байгаа юу|энэ байгаа юу|энэ юу вэ|энэ юу|юу вэ|юу|байна уу)$/.test(normalized);
}

export function shouldHoldForFollowingPhoto(text: string, attachments: Pick<InstagramAttachment, "type">[]) {
  const hasImage = attachments.some((item) => item.type === "image");
  return !hasImage && isDanglingWatchReference(text);
}

export function shouldSendBotReply(reply: string, lastBotReply: string | null) {
  const next = reply.trim();
  if (!next) return false;
  return !(next === STAFF_HANDOFF && (lastBotReply ?? "").trim() === STAFF_HANDOFF);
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
  const skip = new Set<number>();
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (item.hasImage || !isDanglingWatchReference(item.text)) continue;
    const follow = items.findIndex((other, later) =>
      later > index
      && other.senderId === item.senderId
      && other.hasImage
      && withinWindow(item.at, other.at, windowMs)
    );
    if (follow >= 0) skip.add(index);
  }

  return items.flatMap((item, index) => {
    if (skip.has(index)) return [];
    const lead = items.flatMap((other, earlier) =>
      earlier < index && skip.has(earlier) && other.senderId === item.senderId
        ? [other.text.trim()]
        : []
    ).filter(Boolean);
    const text = [...lead, item.text.trim()].filter(Boolean).join("\n");
    return [{ payload: item.payload, text }];
  });
}
