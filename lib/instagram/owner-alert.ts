import { createHash } from "node:crypto";
import { Resend } from "resend";
import { sendOwnerHandoff } from "./graph";
import { adminConversationUrl, type HandoffReason } from "./handoff";

// An owner DM can fail outside the messaging window. Optional fallback
// emails carry only a queue link, never the customer's message or contacts.
export async function notifyOwner(notice: string, conversationId: number, eventId: string, reason: HandoffReason) {
  const dm = await sendOwnerHandoff(notice).catch(() => ({
    ok: false as const, error: "Instagram мэдэгдэл илгээхэд алдаа гарлаа.",
  }));
  if (dm.ok) return dm;
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.INSTAGRAM_ALERT_FROM?.trim();
  const to = process.env.INSTAGRAM_ALERT_TO?.trim();
  const link = adminConversationUrl(conversationId);
  if (!key || !from || !to || !/^https:\/\/\S+$/.test(link)) return dm;
  try {
    const { data, error } = await new Resend(key).emails.send({
      from, to,
      subject: reason === "manual_order" ? "VAULT 13 · Шалгах захиалга" : "VAULT 13 · Хариу шаардлагатай чат",
      text: "Instagram чатыг дэлгүүрийн админ хэсгээс шалгана уу.\n" + link,
    }, {
      idempotencyKey: "ig-" + createHash("sha256").update(eventId).digest("hex"),
      signal: AbortSignal.timeout(3500),
    });
    if (!error && data?.id) return { ok: true as const };
  } catch {
    // Preserve the pending handoff even if both providers are unavailable.
  }
  return { ok: false as const, error: "Instagram болон имэйл мэдэгдэл амжилтгүй боллоо." };
}
