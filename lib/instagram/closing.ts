import { normalizeCustomerText } from "@/lib/instagram/latin";
import type { ConversationTurn } from "@/lib/instagram/types";

export const THANKS_REPLY = "Танд ч баярлалаа 😊";

const CYRILLIC_TO_LATIN: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "i",
  к: "k", л: "l", м: "m", н: "n", о: "o", ө: "o", п: "p", р: "r", с: "s", т: "t", у: "u",
  ү: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "i", ь: "", э: "e",
  ю: "yu", я: "ya",
};

const THANKS_PATTERN = /(?:баяр+л+а*|байр+л+а+|b(?:ai|ay|a)?y?r+l+a+|thanks?(?:\s*you)?|thank\s*you|\bthx\b|\bty\b)/i;
const ACK_PATTERN = /^(?:за+|za+a*|ok(?:ay)?|ок|ойлгол[оо]*|oilgol+o*|ойлгосон|oilgoson|got it|understood|за ойлгол[оо]*|za+ oilgol+o*)$/i;
const FILLER_PATTERN = /^(?:o+|о+|ө+|a+|а+|уу+|uu+|хм+|hm+|мм+|m+)$/i;
const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}|\p{Emoji_Presentation}|\uFE0F|\u200D|\s)+$/u;
const QUESTION_MARK = /[?？]/;
const QUESTION_WORDS = /(?:^|\s)(?:юу|юү|вэ|бэ|уу|үү|хэд|хэдэн|ямар|аль|хаана|хэзээ|яаж|хэн|үнэ|байгаа юу|байна уу|хүргэлт|баталгаа|yu|yuu|ve|be|uu|hed|heden|ymar|yamar|une|vne|bnu)(?:\s|$)/;

function compact(text: string) {
  return text
    .toLowerCase()
    .replace(/[“”«»"'’!?.,…😊😔👍❤️🙏]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function partsOf(text: string) {
  return text.split(/\n+/).map((part) => part.trim()).filter(Boolean);
}

export function customerHasRealQuestion(text: string) {
  if (QUESTION_MARK.test(text)) return true;
  const spoken = normalizeCustomerText(text);
  const raw = compact(text);
  return QUESTION_WORDS.test(spoken) || QUESTION_WORDS.test(raw);
}

export function isFillerMessage(text: string) {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (EMOJI_ONLY.test(trimmed) && !THANKS_PATTERN.test(trimmed)) {
    return !/[👍❤❤️🙏]/u.test(trimmed);
  }
  const spoken = compact(normalizeCustomerText(trimmed) || trimmed);
  const raw = compact(trimmed);
  return FILLER_PATTERN.test(spoken) || FILLER_PATTERN.test(raw);
}

function isThanksPiece(text: string) {
  const raw = compact(text);
  const spoken = compact(normalizeCustomerText(text) || text);
  return THANKS_PATTERN.test(raw) || THANKS_PATTERN.test(spoken) || THANKS_PATTERN.test(text);
}

function isAckPiece(text: string) {
  const raw = compact(text);
  const spoken = compact(normalizeCustomerText(text) || text);
  if (ACK_PATTERN.test(raw) || ACK_PATTERN.test(spoken)) return true;
  if (/[👍❤❤️🙏]/u.test(text) && compact(text.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "")).length === 0) {
    return true;
  }
  return false;
}

export type ClosingKind = "filler" | "thanks" | "ack";

export function closingKind(text: string): ClosingKind | null {
  if (!text.trim() || customerHasRealQuestion(text)) return null;
  const parts = partsOf(text);
  if (parts.length === 0) return isAckPiece(text) ? "ack" : isFillerMessage(text) ? "filler" : null;
  const kinds = parts.map((part) => {
    if (isFillerMessage(part)) return "filler" as const;
    if (isThanksPiece(part)) return "thanks" as const;
    if (isAckPiece(part)) return "ack" as const;
    return null;
  });
  if (kinds.some((kind) => kind == null)) return null;
  if (kinds.some((kind) => kind === "thanks")) return "thanks";
  if (kinds.every((kind) => kind === "filler")) return "filler";
  return "ack";
}

function foldToken(token: string) {
  return token
    .replace(/kh/g, "h")
    .replace(/sh/g, "s")
    .replace(/ch/g, "c")
    .replace(/ts/g, "c")
    .replace(/vv/g, "uu")
    .replace(/[aeiouy]/g, "")
    .replace(/(.)\1+/g, "$1");
}

export function foldShopText(text: string) {
  const splitDigits = text
    .toLowerCase()
    .replace(/(\d)(\p{L})/gu, "$1 $2")
    .replace(/(\p{L})(\d)/gu, "$1 $2");
  const latin = [...splitDigits].map((ch) => CYRILLIC_TO_LATIN[ch] ?? ch).join("");
  return latin
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map(foldToken)
    .filter((token) => token.length > 0);
}

function unique(tokens: string[]) {
  return [...new Set(tokens)];
}

export function restatesShopText(draft: string, previous: string) {
  const next = unique(foldShopText(draft));
  const prior = unique(foldShopText(previous));
  if (next.length === 0 || prior.length === 0) return false;
  if (next.join(" ") === prior.join(" ")) return next.length >= 2 || next[0].length >= 4;
  if (next.length < 3 || prior.length < 3) return false;
  const priorSet = new Set(prior);
  const nextSet = new Set(next);
  const overlap = next.filter((token) => priorSet.has(token)).length;
  const extra = next.filter((token) => !priorSet.has(token) && (token.length >= 2 || /^\d+$/.test(token)));
  if (extra.length >= 2) return false;
  const union = new Set([...next, ...prior]).size;
  const jaccard = union ? overlap / union : 0;
  const coverage = overlap / Math.min(next.length, prior.length);
  const missing = prior.filter((token) => !nextSet.has(token) && token.length >= 3);
  if (missing.length >= 3 && extra.length >= 1) return false;
  return overlap >= 3 && (jaccard >= 0.55 || coverage >= 0.75);
}

export function restatesRecentShopTurn(draft: string, turns: ConversationTurn[] = []) {
  const reply = draft.trim();
  if (!reply || reply === THANKS_REPLY) return false;
  return turns.some((turn) => (turn.role === "bot" || turn.role === "admin") && restatesShopText(reply, turn.text));
}

