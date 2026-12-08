import { formatMnt } from "@/lib/instagram/money";
import { matchStoreFact, type StoreFact } from "@/lib/instagram/store-facts";

export type HandoffReason = "out_of_stock" | "unknown_product" | "manual_order" | "human" | "unanswered";

export type Handoff = {
  reason: HandoffReason;
  summary: string;
};

const ORDER_PHRASE = "одоогоор бэлэн байхгүй, захиалгаар ирнэ";

export function outOfStockReply(name: string, price: number | null, summary: string) {
  const priceText = price && price > 0 ? ` Үнэ ${formatMnt(price)}.` : "";
  return {
    reply: `«${name}» ${ORDER_PHRASE}.${priceText} Хэзээ ирэхийг би хэлэхгүй. Эзэн тантай холбогдоно.`,
    handoff: { reason: "out_of_stock" as const, summary },
  };
}

export function unknownProductReply(summary: string) {
  return {
    reply: `За, энэ бараа ${ORDER_PHRASE}. Үнэ, ирэх хугацааг мэдэхгүй тул эзэн тантай холбогдоно.`,
    handoff: { reason: "unknown_product" as const, summary },
  };
}

export function carriedFactReply(fact: StoreFact, intent: string) {
  const summary = fact.name;
  if (!fact.inStock) return outOfStockReply(fact.name, fact.price, summary);

  const lines = [`«${fact.name}» бэлэн байна. Үнэ ${formatMnt(fact.price)}.`];
  if (fact.compareAtPrice) lines.push(`Өмнөх үнэ ${formatMnt(fact.compareAtPrice)} байсан.`);
  if (fact.note) lines.push(fact.note);
  if (intent === "buy") {
    lines.push("Энэ цаг одоогийн захиалгын хүснэгтэд байхгүй тул эзэн захиалгыг авна.");
    return {
      reply: lines.join("\n"),
      handoff: { reason: "manual_order" as const, summary },
    };
  }
  return { reply: lines.join("\n"), handoff: null };
}

export function factForQuery(query: string | null) {
  return matchStoreFact(query);
}

export function ownerHandoffText(input: {
  customerLabel: string;
  question: string;
  reason: HandoffReason;
  adminUrl: string;
  postUrl?: string | null;
}) {
  const why = {
    out_of_stock: "Дэлгүүрт байгаа бараа дууссан. Захиалгаар авах тухай асуусан.",
    unknown_product: "Каталогт байхгүй бараа асуусан. Үнэ, хугацаа хэлээгүй.",
    manual_order: "Бэлэн цаг асуусан ч захиалгыг системд шууд үүсгэх барааны мөр алга.",
    human: "Хэрэглэгч хүнээр холбогдохыг хүссэн.",
    unanswered: "Чанар, баталгаа, төлбөр зэрэг асуултад бэлэн хариу алга. Эзэн хэлнэ.",
  }[input.reason];

  return [
    "VAULT13: харилцааг танд шилжүүллээ.",
    `Хэрэглэгч: ${input.customerLabel}`,
    `Асуусан: ${input.question}`,
    `Шалтгаан: ${why}`,
    `Харилцаа: ${input.adminUrl}`,
    ...(input.postUrl ? [`Пост: ${input.postUrl}`] : []),
  ].join("\n");
}

function siteBase() {
  return (process.env.VAULT13_SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
}

export function adminConversationUrl(conversationId: number) {
  const path = `/admin/instagram?conversation=${conversationId}`;
  const base = siteBase();
  return base ? `${base}${path}` : path;
}

export function adminInstagramUrl() {
  const base = siteBase();
  return base ? `${base}/admin/instagram` : "/admin/instagram";
}

export function humanAgentEnabled() {
  return process.env.INSTAGRAM_HUMAN_AGENT === "true";
}

export function handoffNotifyStatus(result: { ok: true } | { ok: false; error: string }) {
  if (result.ok) return { notifyStatus: "sent" as const, notifyError: null, pending: false };
  const pending = true;
  if (result.error.includes("тохируулаагүй")) {
    return { notifyStatus: "skipped" as const, notifyError: result.error, pending };
  }
  return { notifyStatus: "failed" as const, notifyError: result.error, pending };
}
