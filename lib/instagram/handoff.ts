import { formatMnt } from "@/lib/instagram/money";

export type HandoffReason = "out_of_stock" | "unknown_product" | "manual_order" | "human" | "unanswered";

export type Handoff = {
  reason: HandoffReason;
  summary: string;
};

export const STAFF_HANDOFF = "Би таныг ажилтантай холболоо, хариу өгтөл түр хүлээнэ үү.";
export const STAFF_HANDOFF_UNCONFIRMED = "Ажилтан удахгүй хариулна, түр хүлээнэ үү.";
export const STAFF_REVIEW_LINE = "Энэ асуултыг ажилтан шалгах шаардлагатай байна. Түр хүлээнэ үү.";

export function replyClaimsHandoff(reply: string) {
  return reply.includes("холболоо") || reply.includes(STAFF_HANDOFF);
}

export function outOfStockReply(name: string, price: number | null, summary: string) {
  const priceText = price && price > 0 ? ` Үнэ ${formatMnt(price)}.` : "";
  return {
    reply: `«${name}» одоогоор үлдэгдэлгүй байна.${priceText} ${STAFF_HANDOFF}`,
    handoff: { reason: "out_of_stock" as const, summary },
  };
}

export function unknownProductReply(summary: string) {
  return {
    reply: `«${summary}» одоогийн каталогоос олдсонгүй. Үнэ, үлдэгдэл, захиалгын боломжийг таамаглахгүй. Өөр нэрээр бичээд үзээрэй.`,
    handoff: null,
  };
}

export function preorderStaffReply(name: string | null) {
  const lead = name?.trim()
    ? `${name.trim()} захиалгаар авчирч өгөх боломжтой.`
    : "Захиалгаар авчирч өгөх боломжтой.";
  return `${lead} ${STAFF_HANDOFF}`;
}

export function unknownProductPurchaseReply(summary: string) {
  return {
    reply: `«${summary}» одоогийн каталогоос олдсонгүй. Захиалгын боломжийг таамаглахгүй. ${STAFF_HANDOFF}`,
    handoff: { reason: "unknown_product" as const, summary },
  };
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
    manual_order: "Бэлэн цагийн захиалга. Хаяг, утас ирсэн тул ажилтан руу шилжүүлэв.",
    human: "Хэрэглэгч хүнээр холбогдохыг хүссэн.",
    unanswered: "Баталгаа, жинхэнэ эсэх зэрэг асуултад бэлэн хариу алга. Ажилтан хэлнэ.",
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

export function handoffQuestion(handoff: Handoff, fallback: string) {
  if (handoff.reason === "manual_order" && handoff.summary.trim()) {
    return handoff.summary.trim().slice(0, 300);
  }
  return fallback.slice(0, 300);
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
