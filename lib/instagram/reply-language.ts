import { customerWroteLatin, normalizeCustomerText } from "@/lib/instagram/latin";
import type { ConversationTurn } from "@/lib/instagram/types";

export type CustomerLanguage = "mn" | "en" | "ru" | "ko" | "zh" | "ja" | "other";

const ENGLISH_MARKERS = new Set([
  "the", "is", "are", "am", "was", "were", "you", "your", "yours", "have", "has", "had",
  "what", "which", "who", "whom", "whose", "how", "much", "many", "please", "can", "could",
  "would", "should", "do", "does", "did", "this", "that", "these", "those", "with", "from",
  "for", "and", "or", "but", "not", "want", "need", "like", "about", "more", "info",
  "information", "price", "available", "stock", "send", "show", "photo", "photos", "picture",
  "pictures", "video", "hello", "hi", "hey", "thanks", "thank", "please", "buy", "order",
  "delivery", "shipping", "return", "refund", "exchange", "where", "when", "why",
]);

const MONGOLIAN_LATIN_MARKERS = new Set([
  "ene", "bnu", "une", "vne", "hed", "bgaa", "bga", "yu", "ve", "sain", "baina", "bainaa",
  "ymar", "yamar", "tsag", "awya", "avya", "hurgelt", "zahialga", "tiim", "mhn",
]);

function tokens(text: string) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

export function detectCustomerLanguage(text: string): CustomerLanguage {
  const raw = text.trim();
  if (!raw) return "mn";
  if (/[ӨөҮү]/.test(raw) || /[А-Яа-яЁё]/.test(raw)) {
    if (/[ЫыЭэЪъ]/.test(raw) && !/[ӨөҮү]/.test(raw)) return "ru";
    return "mn";
  }
  if (/[\uac00-\ud7af]/.test(raw)) return "ko";
  if (/[\u3040-\u30ff]/.test(raw)) return "ja";
  if (/[\u4e00-\u9fff]/.test(raw)) return "zh";
  if (/[\u0600-\u06ff]/.test(raw)) return "other";

  const words = tokens(raw);
  if (words.length === 0) return "mn";
  const mongolianLatin = words.filter((word) => MONGOLIAN_LATIN_MARKERS.has(word)).length;
  const english = words.filter((word) => ENGLISH_MARKERS.has(word)).length;
  if (mongolianLatin > 0 && mongolianLatin >= english) return "mn";
  if (customerWroteLatin(raw) && english === 0) return "mn";
  const normalized = normalizeCustomerText(raw);
  if (mongolianLatin > 0 || (normalized !== words.join(" ") && english === 0 && /[а-яөүё]/i.test(normalized))) {
    return "mn";
  }
  if (english > 0) return "en";
  if (/^[a-z0-9 ?!.,'-]+$/i.test(raw) && words.length >= 3) return "en";
  return "mn";
}

export function isForeignLanguage(language: CustomerLanguage) {
  return language !== "mn";
}

export function replyLanguageForChat(currentText: string, turns: ConversationTurn[] = []): CustomerLanguage {
  const customerMessages = [
    ...turns.filter((turn) => turn.role === "customer").map((turn) => turn.text),
    currentText,
  ];
  const latest = detectCustomerLanguage(currentText);
  if (!isForeignLanguage(latest)) return "mn";
  const sameForeign = customerMessages.filter((message) => detectCustomerLanguage(message) === latest).length;
  return sameForeign >= 2 ? latest : "mn";
}

export function chatAlreadyGreeted(turns: ConversationTurn[] = []) {
  return turns.some((turn) => turn.role === "bot" && turn.text.trim());
}

export function greetingFor(language: CustomerLanguage) {
  if (language === "en") return "Hello.";
  if (language === "ru") return "Здравствуйте.";
  if (language === "ko") return "안녕하세요.";
  if (language === "zh") return "您好。";
  if (language === "ja") return "こんにちは。";
  return "Сайн байна уу.";
}

export function askWhichProductFor(language: CustomerLanguage, greet: boolean) {
  if (language === "en") {
    return greet ? "Hello, which model are you interested in?" : "Which model are you interested in?";
  }
  return greet
    ? "Сайн байна уу, та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?"
    : "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?";
}

export function replyLooksLike(language: CustomerLanguage, reply: string) {
  if (language === "mn") return /[А-Яа-яЁёӨөҮү]/.test(reply);
  if (language === "en") return /[A-Za-z]/.test(reply) && !/[А-Яа-яЁёӨөҮү]/.test(reply);
  return detectCustomerLanguage(reply) === language || !/[А-Яа-яЁёӨөҮү]/.test(reply);
}

export function stripRepeatGreeting(reply: string) {
  return reply
    .replace(/^(сайн байна уу|sain baina uu|hello|hi|hey)[,!.\s]*/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function ensureOpeningGreeting(reply: string, language: CustomerLanguage, turns: ConversationTurn[] = []) {
  if (chatAlreadyGreeted(turns)) {
    const stripped = stripRepeatGreeting(reply);
    return stripped || reply;
  }
  const greeting = greetingFor(language);
  if (reply.toLowerCase().includes(greeting.replace(/[.]$/, "").toLowerCase())) return reply;
  if (language === "mn" && /сайн байна уу/i.test(reply)) return reply;
  return `${greeting} ${reply}`.replace(/\s{2,}/g, " ").trim();
}

const ENGLISH_TO_MONGOLIAN: [RegExp, string][] = [
  [/city delivery is free/gi, "хот дотор хүргэлт үнэгүй"],
  [/free (?:city )?delivery/gi, "хот дотор хүргэлт үнэгүй"],
  [/arrives the same day/gi, "захиалсан өдөртөө очно"],
  [/same[- ]day delivery/gi, "захиалсан өдөртөө хүргэнэ"],
  [/is available(?: now)?/gi, "бэлэн байна"],
  [/are available(?: now)?/gi, "бэлэн байна"],
  [/in stock/gi, "бэлэн"],
  [/out of stock/gi, "дууссан"],
  [/delivery/gi, "хүргэлт"],
  [/\byes\b/gi, "тийм"],
  [/\bno\b/gi, "үгүй"],
  [/\bthe\b/gi, ""],
  [/\bis\b/gi, ""],
  [/\bare\b/gi, ""],
  [/\bnow\b/gi, ""],
];

export function rewriteReplyInMongolian(reply: string) {
  if (/[А-Яа-яЁёӨөҮү]/.test(reply)) return reply;
  let next = reply;
  for (const [pattern, replacement] of ENGLISH_TO_MONGOLIAN) {
    next = next.replace(pattern, replacement);
  }
  next = next.replace(/\s{2,}/g, " ").replace(/\s+([,.])/g, "$1").trim();
  if (/[А-Яа-яЁёӨөҮү]/.test(next)) return next;
  const kept = reply.replace(/\s+/g, " ").trim();
  return kept ? `Энэ мэдээлэл: ${kept}` : "Мэдээллийг монголоор хэлье.";
}

export function orderAskFor(language: CustomerLanguage, explicit: boolean) {
  if (language === "en") {
    return explicit
      ? "Please leave your delivery address and phone number."
      : "If you want to order, please leave your delivery address and phone number.";
  }
  if (language === "ru") {
    return explicit
      ? "Оставьте адрес доставки и номер телефона."
      : "Если хотите заказать, оставьте адрес доставки и номер телефона.";
  }
  return explicit
    ? "Хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй."
    : "Та захиалах бол хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй.";
}

export function orderSiteLineFor(language: CustomerLanguage, website: string) {
  if (language === "en") return `You can also order at ${website}`;
  if (language === "ru") return `Также можно заказать здесь: ${website}`;
  return `Сайтаас ч захиалж болно: ${website}`;
}
