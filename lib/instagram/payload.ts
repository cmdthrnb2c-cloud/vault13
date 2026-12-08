export type InboundInstagramMessage = {
  mid: string;
  senderId: string;
  recipientId: string;
  text: string;
  timestamp: number | null;
  replyToMid: string | null;
  attachments: { type: string; url: string }[];
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? value as Record<string, unknown> : null;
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
      if (!item || !message || message.is_echo === true) continue;

      const mid = typeof message.mid === "string" ? message.mid.trim() : "";
      const senderId = sender && typeof sender.id === "string" ? sender.id.trim() : "";
      const recipientId = recipient && typeof recipient.id === "string" ? recipient.id.trim() : "";
      if (!mid || !senderId || seen.has(mid)) continue;
      seen.add(mid);

      const attachments = Array.isArray(message.attachments)
        ? message.attachments.flatMap((attachment) => {
          const row = asRecord(attachment);
          const payloadRow = row ? asRecord(row.payload) : null;
          const url = payloadRow && typeof payloadRow.url === "string" ? payloadRow.url : "";
          const type = row && typeof row.type === "string" ? row.type : "file";
          return url ? [{ type, url }] : [];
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
      });
    }
  }

  return messages;
}
