import type { InstagramAttachment, InstagramReferral } from "@/lib/instagram/types";

export type InboundInstagramMessage = {
  mid: string;
  senderId: string;
  recipientId: string;
  text: string;
  timestamp: number | null;
  replyToMid: string | null;
  attachments: InstagramAttachment[];
  isEcho: boolean;
  appId: string | null;
  referral: InstagramReferral | null;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? value as Record<string, unknown> : null;
}

function primitiveMetadata(value: unknown): string | number | boolean | null {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  return null;
}

function attachmentMetadata(payload: Record<string, unknown>) {
  const metadata: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (["url", "caption", "title", "text", "permalink", "media_id", "id"].includes(key)) continue;
    const primitive = primitiveMetadata(value);
    if (primitive !== null) metadata[key] = primitive;
  }
  return metadata;
}

function readReferral(value: unknown): InstagramReferral | null {
  const row = asRecord(value);
  if (!row) return null;
  const read = (...keys: string[]) => {
    for (const key of keys) {
      const value = row[key];
      if (typeof value === "string" && value.trim()) return value.trim().slice(0, 300);
    }
    return undefined;
  };
  const referral = {
    ...(read("source") ? { source: read("source") } : {}),
    ...(read("type") ? { type: read("type") } : {}),
    ...(read("ad_id", "adId") ? { adId: read("ad_id", "adId") } : {}),
    ...(read("ref", "referral_id", "referralId") ? { referralId: read("ref", "referral_id", "referralId") } : {}),
    ...(read("ctwa_clid", "click_id", "clickId") ? { clickId: read("ctwa_clid", "click_id", "clickId") } : {}),
  };
  return Object.keys(referral).length > 0 ? referral : null;
}

export function readInboundMessages(payload: unknown): InboundInstagramMessage[] {
  const root = asRecord(payload);
  if (!root || root.object !== "instagram" || !Array.isArray(root.entry)) return [];

  const messages: InboundInstagramMessage[] = [];
  const seen = new Set<string>();

  for (const entry of root.entry) {
    const record = asRecord(entry);
    const messaging = record && Array.isArray(record.messaging) ? record.messaging : [];
    for (const event of messaging) {
      const item = asRecord(event);
      const message = item ? asRecord(item.message) : null;
      const sender = item ? asRecord(item.sender) : null;
      const recipient = item ? asRecord(item.recipient) : null;
      if (!item || !message) continue;

      const mid = typeof message.mid === "string" ? message.mid.trim() : "";
      const senderId = sender && typeof sender.id === "string" ? sender.id.trim() : "";
      const recipientId = recipient && typeof recipient.id === "string" ? recipient.id.trim() : "";
      if (!mid || !senderId || seen.has(mid)) continue;
      seen.add(mid);

      const attachments = Array.isArray(message.attachments)
        ? message.attachments.flatMap((attachment) => {
          const row = asRecord(attachment);
          const payloadRow = row ? asRecord(row.payload) : null;
          const type = row && typeof row.type === "string" ? row.type : "file";
          const url = payloadRow && typeof payloadRow.url === "string" ? payloadRow.url : "";
          if (!url && type !== "story_mention") return [];
          const caption = payloadRow && typeof payloadRow.caption === "string"
            ? payloadRow.caption
            : payloadRow && typeof payloadRow.title === "string"
              ? payloadRow.title
              : payloadRow && typeof payloadRow.text === "string"
                ? payloadRow.text
              : undefined;
          const permalink = payloadRow && typeof payloadRow.permalink === "string"
            ? payloadRow.permalink
            : undefined;
          const mediaId = payloadRow && typeof payloadRow.media_id === "string"
            ? payloadRow.media_id
            : payloadRow && typeof payloadRow.id === "string"
              ? payloadRow.id
              : undefined;
          const metadata = payloadRow ? attachmentMetadata(payloadRow) : {};
          return [{
            type,
            url,
            ...(caption ? { caption } : {}),
            ...(permalink ? { permalink } : {}),
            ...(mediaId ? { mediaId } : {}),
            ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
          }];
        })
        : [];

      const replyTo = asRecord(message.reply_to);
      const replyToMid = replyTo && typeof replyTo.mid === "string" ? replyTo.mid.trim() : "";

      messages.push({
        mid,
        senderId,
        recipientId,
        text: typeof message.text === "string" ? message.text.slice(0, 4000) : "",
        timestamp: typeof item.timestamp === "number" ? item.timestamp : null,
        replyToMid: replyToMid || null,
        attachments,
        isEcho: message.is_echo === true,
        appId: typeof item.app_id === "string" || typeof item.app_id === "number"
          ? String(item.app_id)
          : typeof message.app_id === "string" || typeof message.app_id === "number" ? String(message.app_id) : null,
        referral: readReferral(item.referral ?? message.referral),
      });
    }
  }

  return messages;
}
