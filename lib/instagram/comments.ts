export type InboundInstagramComment = {
  commentId: string;
  mediaId: string | null;
  fromId: string;
  username: string | null;
  text: string;
  permalink: string | null;
  entryId: string | null;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? value as Record<string, unknown> : null;
}

function textOf(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export function readInboundComments(payload: unknown): InboundInstagramComment[] {
  const root = asRecord(payload);
  if (!root || root.object !== "instagram" || !Array.isArray(root.entry)) return [];

  const comments: InboundInstagramComment[] = [];
  const seen = new Set<string>();

  for (const entry of root.entry) {
    const record = asRecord(entry);
    const changes = record && Array.isArray(record.changes) ? record.changes : [];
    const entryId = textOf(record?.id) || null;
    for (const change of changes) {
      const item = asRecord(change);
      const field = textOf(item?.field);
      if (field !== "comments" && field !== "live_comments") continue;
      const value = item ? asRecord(item.value) : null;
      if (!value) continue;
      const from = asRecord(value.from);
      const media = asRecord(value.media);
      const commentId = textOf(value.id);
      const fromId = textOf(from?.id);
      if (!commentId || !fromId || seen.has(commentId)) continue;
      seen.add(commentId);
      const permalink = textOf(value.permalink) || textOf(media?.permalink) || null;
      comments.push({
        commentId,
        mediaId: textOf(media?.id) || null,
        fromId,
        username: textOf(from?.username) || null,
        text: textOf(value.text).slice(0, 2000),
        permalink,
        entryId,
      });
    }
  }

  return comments;
}

export function isOwnInstagramComment(fromId: string, entryId: string | null, businessId: string | null) {
  if (!fromId) return true;
  if (businessId && fromId === businessId) return true;
  if (entryId && fromId === entryId) return true;
  return false;
}

export function isNoiseComment(text: string) {
  const withoutMentions = text.replace(/@[A-Za-z0-9._]+/g, " ");
  const withoutEmoji = withoutMentions.replace(/\p{Extended_Pictographic}|\p{Emoji_Component}/gu, " ");
  const words = withoutEmoji.replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return words.length === 0;
}

export function publicPricesEnabled(value = process.env.INSTAGRAM_PUBLIC_PRICE) {
  const normalized = value?.trim().toLowerCase();
  return normalized !== "false" && normalized !== "0" && normalized !== "off";
}

function clipAtWord(value: string, max: number) {
  const text = value.trim();
  if (text.length <= max) return text;
  const slice = text.slice(0, max);
  const space = slice.lastIndexOf(" ");
  return (space > 12 ? slice.slice(0, space) : slice).trim().replace(/[.,:;]+$/, "");
}

export function buildPublicCommentReply(fullAnswer: string, showPrice: boolean) {
  let short = fullAnswer.split("\n").map((line) => line.trim()).find(Boolean) ?? "";
  if (!showPrice) {
    short = short.replace(/\d[\d\s\u00A0.,]*₮/g, "").replace(/\s{2,}/g, " ").trim();
  }
  short = clipAtWord(short, 80);
  const tail = "Дэлгэрэнгүйг DM-ээр илгээлээ 🙌";
  return short ? `${short} ${tail}` : tail;
}

export function privateCommentBody(commentId: string, text: string) {
  return {
    recipient: { comment_id: commentId },
    message: { text: text.slice(0, 1000) },
  };
}
