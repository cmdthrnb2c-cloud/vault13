import { ORDER_WEBSITE } from "@/lib/instagram/faq";
import type { ConversationTurn } from "@/lib/instagram/types";

export const ULAANBAATAR_TZ = "Asia/Ulaanbaatar";

const WEBSITE_HOST = /vault13-six\.vercel\.app/i;
const WEBSITE_URL = /https?:\/\/(?:www\.)?vault13-six\.vercel\.app(?:\/[^\s]*)?/gi;

const SITE_CLAUSES = [
  /Сайтаас ч захиалж болно:\s*/gi,
  /Сайтаас QPay:\s*/gi,
  /You can also order at\s*/gi,
  /Также можно заказать здесь:\s*/gi,
  /여기에서 주문할 수도 있습니다:\s*/gi,
  /也可以在这里订购[：:]\s*/gi,
  /こちらからも注文できます:\s*/gi,
];

export function replyContainsWebsiteLink(text: string) {
  return WEBSITE_HOST.test(text) || text.includes(ORDER_WEBSITE);
}

export function ulaanbaatarDayKey(at: Date | number | string = Date.now()) {
  const date = at instanceof Date ? at : new Date(at);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ULAANBAATAR_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function startOfUlaanbaatarDayIso(now: Date | number | string = Date.now()) {
  const day = ulaanbaatarDayKey(now);
  if (!day) return new Date(0).toISOString();
  return new Date(`${day}T00:00:00+08:00`).toISOString();
}

function turnTimestamp(turn: ConversationTurn) {
  if (turn.createdAt == null || turn.createdAt === "") return null;
  const value = typeof turn.createdAt === "number" ? turn.createdAt : Date.parse(String(turn.createdAt));
  return Number.isFinite(value) ? value : null;
}

export function websiteAlreadySentToday(
  turns: ConversationTurn[],
  now: Date | number | string = Date.now(),
) {
  const today = ulaanbaatarDayKey(now);
  return turns.some((turn) => {
    if (turn.role !== "bot") return false;
    if (!replyContainsWebsiteLink(turn.text)) return false;
    const at = turnTimestamp(turn);
    if (at == null) return true;
    return ulaanbaatarDayKey(at) === today;
  });
}

export function stripWebsiteLink(reply: string) {
  let next = reply;
  for (const clause of SITE_CLAUSES) next = next.replace(new RegExp(clause.source, clause.flags), " ");
  next = next.replace(new RegExp(WEBSITE_URL.source, WEBSITE_URL.flags), " ");
  for (const clause of SITE_CLAUSES) next = next.replace(new RegExp(clause.source, clause.flags), " ");
  next = next
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([.,!?。！？])/g, "$1")
    .replace(/:\s*$/g, "")
    .replace(/\s+:/g, ":")
    .replace(/([.!?。！？])\1+/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
  return next;
}
