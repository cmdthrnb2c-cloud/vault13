import { ENGLISH_DICTIONARY } from "@/lib/instagram/english-dictionary";
import { convertLatinMongolianReply, customerWroteLatin, isBrandLatinToken, knownLatinMongolian, normalizeCustomerText } from "@/lib/instagram/latin";
import type { ConversationTurn } from "@/lib/instagram/types";

export type CustomerLanguage = "mn" | "en" | "ru" | "ko" | "zh" | "ja" | "other";

const ENGLISH_MARKERS = new Set([
  "the", "is", "are", "am", "was", "were", "you", "your", "yours", "have", "has", "had",
  "year", "years", "warranty", "comes", "made", "accept", "only", "sold", "out", "pay", "cash", "card",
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
  if (/[А-Яа-яЁёӨөҮү]/.test(raw)) return "mn";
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
  return "Сайн байна уу 😊";
}

const WHICH_PRODUCT: Record<CustomerLanguage, { greet: string; again: string }> = {
  mn: {
    greet: "Сайн байна уу, та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?",
    again: "Та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?",
  },
  en: {
    greet: "Hello, which model are you interested in?",
    again: "Which model are you interested in?",
  },
  ru: {
    greet: "Здравствуйте, какая модель вас интересует?",
    again: "Какая модель вас интересует?",
  },
  ko: {
    greet: "안녕하세요, 어떤 모델에 관심이 있으신가요?",
    again: "어떤 모델에 관심이 있으신가요?",
  },
  zh: {
    greet: "您好，您对哪款感兴趣？",
    again: "您对哪款感兴趣？",
  },
  ja: {
    greet: "こんにちは、どのモデルにご興味がありますか？",
    again: "どのモデルにご興味がありますか？",
  },
  other: {
    greet: "Hello, which model are you interested in?",
    again: "Which model are you interested in?",
  },
};

export function askWhichProductFor(language: CustomerLanguage, greet: boolean) {
  const lines = WHICH_PRODUCT[language] ?? WHICH_PRODUCT.other;
  return greet ? lines.greet : lines.again;
}

export function askPhotoModelFor(language: CustomerLanguage) {
  if (language === "en" || language === "other") return "I could not identify the photo. Which model is it?";
  if (language === "ru") return "Не удалось распознать фото. Какая это модель?";
  if (language === "ko") return "사진을 확인하지 못했습니다. 어떤 모델인가요?";
  if (language === "zh") return "无法识别这张照片。请问是哪一款？";
  if (language === "ja") return "写真を特定できませんでした。どのモデルですか？";
  return "Зургийг сайн таньсангүй. Ямар загвар болохыг бичээд өгөөч?";
}

export function askWhichWatchFor(language: CustomerLanguage) {
  if (language === "en" || language === "other") return "Please tell me the model, or send a photo.";
  if (language === "ru") return "Напишите модель или пришлите фото.";
  if (language === "ko") return "모델명을 알려 주시거나 사진을 보내 주세요.";
  if (language === "zh") return "请告诉我型号，或发送照片。";
  if (language === "ja") return "モデル名を教えていただくか、写真を送ってください。";
  return "Аль загвар болохыг хэлээч, эсвэл зургаа явуулаарай.";
}

export function orderThanksFor(language: CustomerLanguage) {
  if (language === "en" || language === "other") return "Thank you, your order is recorded.";
  if (language === "ru") return "Спасибо, заказ записан.";
  if (language === "ko") return "감사합니다. 주문이 기록되었습니다.";
  if (language === "zh") return "谢谢，订单已记录。";
  if (language === "ja") return "ありがとうございます。注文を記録しました。";
  return "Баярлалаа, захиалгыг тань бүртгэлээ.";
}

export function replyLooksLike(language: CustomerLanguage, reply: string) {
  if (language === "mn") {
    if (/[А-Яа-яЁёӨөҮү]/.test(reply)) return true;
    if (looksLikeLatinMongolianReply(reply) || isLatinMongolian(reply)) {
      return !tokens(reply).some((word) => ENGLISH_MARKERS.has(word));
    }
    if (looksLikeEnglishReply(reply)) return false;
    if (tokens(reply).some((word) => ENGLISH_MARKERS.has(word) || SHORT_ENGLISH_REPLIES.has(word))) return false;
    return !/\b(the|is|are|and|for|with|you|can|has|have|delivery|payment|stock|free|card|cash|warranty|year|yes|ok|okay|sure)\b/i.test(reply);
  }
  if (language === "en") return /[A-Za-z]/.test(reply) && !/[А-Яа-яЁёӨөҮү\uac00-\ud7af\u3040-\u30ff\u4e00-\u9fff]/.test(reply);
  if (language === "ru") return /[А-Яа-яЁё]/.test(reply);
  if (language === "ko") return /[\uac00-\ud7af]/.test(reply);
  if (language === "ja") return /[\u3040-\u30ff]/.test(reply);
  if (language === "zh") return /[\u4e00-\u9fff]/.test(reply) && !/[\u3040-\u30ff]/.test(reply);
  return detectCustomerLanguage(reply) === language;
}

function isLatinMongolian(reply: string) {
  if (/[А-Яа-яЁёӨөҮү]/.test(reply)) return false;
  const words = tokens(reply);
  const markers = words.filter((word) => MONGOLIAN_LATIN_MARKERS.has(word) || LATIN_MN_WORDS.has(word)).length;
  return markers > 0 && markers >= words.filter((word) => ENGLISH_MARKERS.has(word)).length;
}

const SHORT_ENGLISH_REPLIES = new Set(["yes", "ok", "okay", "sure", "no", "thanks"]);

const LATIN_MN_WORDS = new Set([
  "gan", "sapfir", "shiltei", "shil", "avtomat", "kvarts", "belen", "hurgelt", "une", "hed",
]);

export function stripRepeatGreeting(reply: string) {
  return reply
    .replace(/^(сайн байна уу(?:\s*😊)?|sain baina uu|hello|hi|hey)[,!.\s]*/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function normalizeGreetingForms(text: string) {
  return text.replace(/Сайн байна уу(?:\s*😊)?\.?/gi, "Сайн байна уу.");
}

export function ensureOpeningGreeting(reply: string, language: CustomerLanguage, turns: ConversationTurn[] = []) {
  if (chatAlreadyGreeted(turns)) {
    const stripped = stripRepeatGreeting(reply);
    return stripped || reply;
  }
  const greeting = greetingFor(language);
  const bare = greeting.replace(/[.]$/, "");
  if (reply.toLowerCase().startsWith(bare.toLowerCase())) return reply;
  if (language === "mn" && /^сайн байна уу/i.test(reply)) return reply;
  const withoutRepeat = stripRepeatGreeting(reply) || reply;
  return `${greeting} ${withoutRepeat}`.replace(/\s{2,}/g, " ").trim();
}

const ENGLISH_SHOP_PHRASES: [RegExp, string][] = [
  [/\bfree delivery\b/gi, "хүргэлт үнэгүй"],
  [/\bout of stock\b/gi, "бэлэн биш"],
  [/\bin stock\b/gi, "бэлэн"],
  [/\bdelivery\b/gi, "хүргэлт"],
  [/\bfree\b/gi, "үнэгүй"],
];

function isLatinMongolianToken(word: string) {
  return MONGOLIAN_LATIN_MARKERS.has(word)
    || LATIN_MN_WORDS.has(word)
    || LATIN_REPLY_WORDS.has(word)
    || LATIN_MONGOLIAN_SHORT.has(word)
    || Boolean(knownLatinMongolian(word));
}

function looksLikeLatinMongolianReply(reply: string) {
  if (/[А-Яа-яЁёӨөҮү]/.test(reply)) return false;
  const words = tokens(reply);
  return words.some((word) => (
    MONGOLIAN_LATIN_MARKERS.has(word)
    || LATIN_MN_WORDS.has(word)
    || LATIN_REPLY_WORDS.has(word)
    || LATIN_MONGOLIAN_SHORT.has(word)
  ));
}

const LATIN_MONGOLIAN_SHORT = new Set([
  "za", "bayrlalaa", "bayarlaa", "bayrlala", "tiim", "tiimee",
  "bayna", "baina", "bainaa", "bn", "bna", "bnu", "bgaa", "bga",
  "zahialah", "zahialakh", "zahialga", "bolno", "uu", "une", "hed", "sain",
]);

const CHAT_ENGLISH = new Set([
  "alrighty", "okie", "thx", "pls", "brb", "asap", "fyi", "idk", "lol", "np", "ty", "k",
]);

export function looksLikeEnglishReply(reply: string) {
  if (/[А-Яа-яЁёӨөҮү\uac00-\ud7af\u3040-\u30ff\u4e00-\u9fff]/.test(reply)) return false;
  if (looksLikeLatinMongolianReply(reply) || isLatinMongolian(reply)) return false;
  const words = tokens(reply);
  if (words.length === 0) return false;
  if (words.some((word) => isLatinMongolianToken(word))) return false;
  const remaining = words.filter((word) => !/^[0-9]+[a-z]*$/i.test(word) && !isBrandLatinToken(word));
  if (remaining.length === 0) return false;
  return remaining.some((word) => (
    CHAT_ENGLISH.has(word)
    || ENGLISH_MARKERS.has(word)
    || SHORT_ENGLISH_REPLIES.has(word)
    || ENGLISH_FUNCTION_WORDS.has(word)
    || COMMON_ENGLISH_WORDS.has(word)
    || (word.length >= 3 && ENGLISH_DICTIONARY.has(word))
  ));
}

const COMMON_ENGLISH_WORDS = new Set([
  "yes", "yep", "yeah", "ok", "okay", "sure", "no", "nope", "thanks", "thank", "please",
  "cool", "great", "alright", "sorry", "welcome", "hello", "hi", "hey", "bye",
  "fine", "good", "nice", "right", "correct", "perfect", "awesome", "wonderful",
  "certainly", "absolutely", "definitely", "maybe", "perhaps", "problem", "moment",
  "course", "welcome", "sorry", "thanks", "please", "help", "wait", "later",
  "today", "tomorrow", "now", "here", "there", "again", "also", "very", "really",
  "just", "only", "still", "already", "soon", "next", "last", "first",
  "one", "two", "three", "four", "five", "both", "all", "any", "some", "each",
  "me", "my", "we", "our", "us", "they", "them", "their", "he", "she", "his", "her",
  "will", "shall", "may", "might", "must", "can", "could", "would", "should",
  "do", "does", "did", "done", "doing", "get", "got", "give", "gave", "go", "going",
  "come", "came", "see", "saw", "know", "think", "want", "need", "like", "love",
  "make", "made", "take", "took", "tell", "said", "say", "ask", "asked",
  "buy", "bought", "order", "ordered", "pay", "paid", "send", "sent", "show",
  "look", "looking", "watch", "price", "cost", "stock", "available", "delivery",
  "shipping", "return", "refund", "exchange", "warranty", "color", "size",
  "black", "blue", "green", "white", "red", "gold", "silver",
  "free", "cash", "card", "phone", "address", "name", "model", "product",
]);

const ENGLISH_FUNCTION_WORDS = new Set([
  "of", "the", "a", "an", "to", "for", "and", "or", "in", "on", "at", "is", "are", "be", "it", "this", "that",
]);

const LATIN_REPLY_WORDS = new Set([
  "hot", "dotor", "unegui", "hurgelt", "belen", "baina", "uldeegeerei", "utasaa",
]);

export function latinMongolianToCyrillic(reply: string) {
  let next = reply;
  for (const [pattern, replacement] of ENGLISH_SHOP_PHRASES) {
    next = next.replace(pattern, replacement);
  }
  return convertLatinMongolianReply(next);
}

export function replyNeedsTranslation(reply: string, language: CustomerLanguage) {
  return !replyLooksLike(language, reply);
}

const FACT_GROUPS: { source: RegExp; kept: RegExp }[] = [
  { source: /\bblack\b|хар/i, kept: /\bblack\b|хар|검정|чёрн|黑色|黒/i },
  { source: /\bblue\b|цэнхэр/i, kept: /\bblue\b|цэнхэр|파랑|син|蓝色|青/i },
  { source: /\bgreen\b|ногоон/i, kept: /\bgreen\b|ногоон|초록|зелён|绿色|緑/i },
  { source: /\bwhite\b|цагаан/i, kept: /\bwhite\b|цагаан|흰|бел|白色|白/i },
  { source: /\b(?:in stock|available)\b|бэлэн(?! биш|ээр)/i, kept: /\b(?:in stock|available)\b|бэлэн(?! биш)|재고|наличи|有货|在庫/i },
  { source: /\b(?:out of stock|not available|unavailable|sold out)\b|бэлэн биш|дууссан/i, kept: /\b(?:out of stock|not available|unavailable|sold out)\b|бэлэн биш|дууссан|байхгүй|품절|재고가 없|无货|在庫なし/i },
  { source: /\bdelivery\b|хүргэлт/i, kept: /\bdelivery\b|хүргэлт|배송|достав|配送/i },
  { source: /\bfree\b|үнэгүй/i, kept: /\bfree\b|үнэгүй|무료|бесплат|免费|無料/i },
  { source: /\bcountryside\b|орон нутаг/i, kept: /\bcountryside\b|орон нут|지방|сельск|外地|地方/i },
  { source: /\bcargo\b|ачаа/i, kept: /\bcargo\b|ачаа|운임|화물|груз|运费|送料|運賃/i },
  { source: /\bcash\b|бэлнээр|бэлэн мөнгө/i, kept: /\bcash\b|бэлнээр|бэлэн мөнгө|현금|наличн|现金|現金/i },
  { source: /\bcard\b|карт/i, kept: /\bcard\b|карт|카드|刷卡|カード/i },
  { source: /904L/i, kept: /904L/i },
  { source: /\bsapphire\b|сафир|сапфир|sapfir/i, kept: /\bsapphire\b|сафир|сапфир|사파이어|サファイア|蓝宝石/i },
  { source: /\bautomatic\b|автомат|avtomat/i, kept: /\bautomatic\b|автомат|오토매틱|自动|自動/i },
  { source: /\bquartz\b|кварц|kvarts/i, kept: /\bquartz\b|кварц|쿼츠|石英/i },
  { source: /\bwarranty\b|баталгаа/i, kept: /\bwarranty\b|баталгаа|보증|гарант|保修|保証/i },
];

export function preservedFacts(original: string, translated: string, catalogNames: string[] = []) {
  const prices = original.match(/\d{1,3}(?:[,\s]\d{3})*\s*₮/g) ?? [];
  if (prices.some((price) => !translated.includes(price.replace(/\s+/g, "")) && !translated.includes(price))) return false;
  if (prices.length === 0 && /\d{1,3}(?:[,\s]\d{3})*\s*₮/.test(translated)) return false;
  const numbers = original.match(/\d+/g) ?? [];
  if (numbers.some((number) => !translated.includes(number))) return false;
  if (!catalogNames
    .filter((name) => original.toLowerCase().includes(name.toLowerCase()))
    .every((name) => translated.toLowerCase().includes(name.toLowerCase()))) {
    return false;
  }
  if (!FACT_GROUPS.every((group) => !group.source.test(original) || group.kept.test(translated))) return false;
  const originalOut = /\b(?:out of stock|not available|unavailable|sold out)\b|бэлэн биш|дууссан/i.test(original);
  const translatedIn = (/\b(?:in stock|available)\b|бэлэн байна|бэлэн\.|재고가 있/i.test(translated))
    && !/\b(?:out of stock|not available|unavailable|sold out)\b|бэлэн биш|дууссан|품절|재고가 없/i.test(translated);
  if (originalOut && translatedIn) return false;
  const originalPaid = /(pays the cargo|customer pays|paid by the customer|харилцагч төлнө)/i.test(original);
  const translatedFreeOnly = /(free|үнэгүй|무료|免费|無料)/i.test(translated)
    && !/(pays|paid|төлнө|부담|顾客|客户|お客様負担)/i.test(translated);
  if (originalPaid && translatedFreeOnly) return false;
  const originalCash = /\bcash\b|бэлнээр|бэлэн мөнгө/i.test(original);
  const originalCard = /\bcard\b|карт/i.test(original);
  const translatedCash = /\bcash\b|бэлнээр|бэлэн мөнгө|현금|наличн|现金|現金/i.test(translated);
  const translatedCard = /\bcard\b|карт|카드|刷卡|カード/i.test(translated);
  if (originalCash && !originalCard && translatedCard) return false;
  if (originalCard && !originalCash && translatedCash) return false;
  return true;
}

type ReplyFacts = {
  product: string | null;
  price: string | null;
  colors: string[];
  stock: "in" | "out" | null;
  soldOutColors: string[];
  cash: boolean;
  card: boolean;
  payment: boolean;
  cityFree: boolean;
  countrysidePaid: boolean;
  warrantyYears: string | null;
  material: boolean;
  automatic: boolean;
};

function extractReplyFacts(reply: string, catalogNames: string[]): ReplyFacts {
  const product = catalogNames.find((name) => reply.toLowerCase().includes(name.toLowerCase())) ?? null;
  const price = reply.match(/\d{1,3}(?:,\d{3})*\s*₮/)?.[0]?.replace(/\s+/g, "") ?? null;
  const colors = [
    ["black", "хар", "검정"],
    ["blue", "цэнхэр", "파랑"],
    ["green", "ногоон", "초록"],
    ["white", "цагаан", "흰"],
  ].flatMap(([en, mn, ko]) => new RegExp(`\\b${en}\\b|${mn}|${ko}`, "i").test(reply) ? [en] : []);
  const soldOutColors = [
    ["black", "хар"],
    ["blue", "цэнхэр"],
    ["green", "ногоон"],
    ["white", "цагаан"],
  ].flatMap(([en, mn]) => new RegExp(`(?:\\b${en}\\b|${mn}).{0,16}(?:sold out|out of stock|дууссан)|(?:sold out|out of stock|дууссан).{0,16}(?:\\b${en}\\b|${mn})`, "i").test(reply) ? [en] : []);
  const productOut = /\b(?:out of stock|not available|unavailable)\b|бэлэн биш/i.test(reply)
    || (/\bsold out\b|дууссан/i.test(reply) && soldOutColors.length === 0);
  const stock = productOut
    ? "out"
    : /\b(?:in stock|available)\b|бэлэн(?!ээр| биш)/i.test(reply)
      ? "in"
      : null;
  const cash = /\bcash\b|бэлнээр|бэлэн мөнгө/i.test(reply);
  const card = /\bcard\b|карт/i.test(reply);
  return {
    product,
    price,
    colors,
    stock,
    soldOutColors,
    cash,
    card,
    payment: cash || card || /\b(?:pay|payment)\b|хүргэлт дээр/i.test(reply),
    cityFree: (/\bcity\b|хот дотор|A zone|А бүс|хотын А/i.test(reply) && /\bfree\b|үнэгүй/i.test(reply))
      || /delivery in the city is free|хот дотор хүргэлт үнэгүй|хотын А бүсэд хүргэлт үнэгүй/i.test(reply),
    countrysidePaid: /\bcountryside\b|орон нут|cargo fee|ачаа/i.test(reply),
    warrantyYears: reply.match(/(\d+)\s*(?:year|years|жил|년)/i)?.[1] ?? null,
    material: /904L|sapphire|сафир|сапфир|sapfir/i.test(reply),
    automatic: /\bautomatic\b|автомат|avtomat/i.test(reply),
  };
}

const COLOR_WORDS: Record<CustomerLanguage, Record<string, string>> = {
  mn: { black: "хар", blue: "цэнхэр", green: "ногоон", white: "цагаан" },
  en: { black: "black", blue: "blue", green: "green", white: "white" },
  ru: { black: "чёрный", blue: "синий", green: "зелёный", white: "белый" },
  ko: { black: "검정", blue: "파랑", green: "초록", white: "흰색" },
  zh: { black: "黑色", blue: "蓝色", green: "绿色", white: "白色" },
  ja: { black: "黒", blue: "青", green: "緑", white: "白" },
  other: { black: "black", blue: "blue", green: "green", white: "white" },
};

export function translateReplyDeterministically(reply: string, language: CustomerLanguage, catalogNames: string[] = []) {
  const short = reply.trim().toLowerCase().replace(/[.!]+$/g, "");
  if (language === "mn" && short === "yes") return "Тийм.";
  if (language === "mn" && (short === "ok" || short === "okay" || short === "sure")) return "За.";
  const facts = extractReplyFacts(reply, catalogNames);
  const sentences: string[] = [];
  const colors = facts.colors.map((color) => COLOR_WORDS[language][color]).filter(Boolean);
  const name = facts.product;

  if (facts.payment) {
    const cash = facts.cash;
    const card = facts.card;
    if (language === "mn" && cash && card) sentences.push("Хүргэлт дээр бэлнээр эсвэл картаар төлж болно.");
    else if (language === "mn" && cash) sentences.push("Хүргэлт дээр бэлнээр төлнө.");
    else if (language === "mn" && card) sentences.push("Зөвхөн картаар төлнө.");
    else if (language === "ko" && cash && card) sentences.push("결제는 배송 시 현금 또는 카드로 할 수 있습니다.");
    else if (language === "ko" && cash) sentences.push("배송 시 현금으로 결제합니다.");
    else if (language === "ko" && card) sentences.push("카드로만 결제합니다.");
    else if (language === "en" && cash && card) sentences.push("You can pay on delivery by cash or card.");
    else if (language === "en" && cash) sentences.push("Payment is made on delivery in cash.");
    else if (language === "en" && card) sentences.push("We accept card payment only.");
    else if (language === "zh" && cash && card) sentences.push("货到付款，可现金或刷卡。");
    else if (language === "zh" && cash) sentences.push("货到付款，仅收现金。");
    else if (language === "zh" && card) sentences.push("仅接受刷卡。");
    else if (language === "ja" && cash && card) sentences.push("配達時に現金またはカードで支払えます。");
    else if (language === "ja" && cash) sentences.push("配達時に現金で支払います。");
    else if (language === "ja" && card) sentences.push("カード払いのみです。");
    else return null;
  }

  if (facts.cityFree && language === "mn") sentences.push("Хотын А бүсэд хүргэлт үнэгүй.");
  if (facts.cityFree && language === "ko") sentences.push("울란바토르 A구역 배송은 무료입니다.");
  if (facts.cityFree && language === "en") sentences.push("Delivery in Ulaanbaatar's A zone is free.");
  if (facts.cityFree && language === "zh") sentences.push("乌兰巴托A区配送免费。");
  if (facts.cityFree && language === "ja") sentences.push("ウランバートルAゾーンの配送は無料です。");
  if (facts.countrysidePaid && language === "mn") sentences.push("Орон нутагт ачааны хөлсийг харилцагч төлнө.");
  if (facts.countrysidePaid && language === "ko") sentences.push("지방 배송의 화물비는 고객이 부담합니다.");
  if (facts.countrysidePaid && language === "en") sentences.push("For the countryside, the customer pays the cargo fee.");
  if (facts.countrysidePaid && language === "zh") sentences.push("外地运费由顾客支付。");
  if (facts.countrysidePaid && language === "ja") sentences.push("地方配送の送料はお客様負担です。");

  if (name && colors.length > 0 && language === "mn") sentences.push(`${name} ${colors.join(", ")} өнгөтэй.`);
  if (name && colors.length > 0 && language === "ko") sentences.push(`${name} 색상은 ${colors.join(", ")}입니다.`);
  if (name && colors.length > 0 && language === "en") sentences.push(`${name} comes in ${colors.join(", ")}.`);
  if (name && colors.length > 0 && language === "zh") sentences.push(`${name} 有${colors.join("、")}。`);
  if (name && colors.length > 0 && language === "ja") sentences.push(`${name} は${colors.join("、")}があります。`);

  for (const color of facts.soldOutColors) {
    const label = COLOR_WORDS[language][color];
    if (language === "mn") sentences.push(`${label} дууссан.`);
    if (language === "ko") sentences.push(`${label} 색상은 품절입니다.`);
    if (language === "en") sentences.push(`${color} is sold out.`);
    if (language === "zh") sentences.push(`${label}已售罄。`);
    if (language === "ja") sentences.push(`${label}は売り切れです。`);
  }

  if (name && facts.stock === "in" && language === "mn") {
    sentences.push(facts.colors.includes("black") && facts.soldOutColors.length === 0 ? "Хар нь бэлэн." : `${name} бэлэн байна.`);
  }
  if (name && facts.stock === "out" && language === "mn") sentences.push(`${name} бэлэн биш.`);
  if (name && facts.stock === "in" && language === "ko") sentences.push(`${name} 재고가 있습니다.`);
  if (name && facts.stock === "out" && language === "ko") sentences.push(`${name} 재고가 없습니다.`);
  if (name && facts.stock === "in" && language === "en") sentences.push(`${name} is in stock.`);
  if (name && facts.stock === "out" && language === "en") sentences.push(`${name} is out of stock.`);
  if (name && facts.price && language === "mn") sentences.push(`Үнэ ${facts.price}.`);
  if (name && facts.price && language === "ko") sentences.push(`가격은 ${facts.price}입니다.`);
  if (name && facts.price && language === "en") sentences.push(`The price is ${facts.price}.`);

  if (name && facts.warrantyYears && language === "mn") sentences.push(`${name} ${facts.warrantyYears} жилийн баталгаатай.`);
  if (name && facts.warrantyYears && language === "ko") sentences.push(`${name} 보증 기간은 ${facts.warrantyYears}년입니다.`);
  if (name && facts.warrantyYears && language === "en") sentences.push(`${name} has a ${facts.warrantyYears} year warranty.`);
  if (name && facts.warrantyYears && language === "zh") sentences.push(`${name} 保修 ${facts.warrantyYears} 年。`);
  if (name && facts.warrantyYears && language === "ja") sentences.push(`${name} の保証期間は${facts.warrantyYears}年です。`);

  if (name && facts.material && language === "mn") {
    sentences.push(`${name} 904L ган, сапфир шилтэй${facts.automatic ? ", автомат" : ""}.`);
  }

  const rendered = sentences.join(" ").trim();
  if (!rendered) return null;
  if (!preservedFacts(reply, rendered, catalogNames)) return null;
  if (replyNeedsTranslation(rendered, language)) return null;
  return rendered;
}

export function rewriteReplyForLanguage(reply: string, language: CustomerLanguage) {
  if (language === "mn" && looksLikeLatinMongolianReply(reply)) {
    return latinMongolianToCyrillic(reply);
  }
  return reply;
}

export function rewriteReplyInMongolian(reply: string) {
  return rewriteReplyForLanguage(reply, "mn");
}

export function orderAskFor(language: CustomerLanguage, explicit: boolean) {
  if (language === "en" || language === "other") {
    return explicit
      ? "Please leave your delivery address and phone number."
      : "If you want to order, please leave your delivery address and phone number.";
  }
  if (language === "ru") {
    return explicit
      ? "Оставьте адрес доставки и номер телефона."
      : "Если хотите заказать, оставьте адрес доставки и номер телефона.";
  }
  if (language === "ko") {
    return explicit
      ? "배송 주소와 전화번호를 남겨 주세요."
      : "주문하시려면 배송 주소와 전화번호를 남겨 주세요.";
  }
  if (language === "zh") {
    return explicit
      ? "请留下送货地址和电话号码。"
      : "如果要订购，请留下送货地址和电话号码。";
  }
  if (language === "ja") {
    return explicit
      ? "配送先住所と電話番号を残してください。"
      : "注文する場合は、配送先住所と電話番号を残してください。";
  }
  return explicit
    ? "Хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй."
    : "Та захиалах бол хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй.";
}

export function orderSiteLineFor(language: CustomerLanguage, website: string) {
  if (language === "en" || language === "other") return `You can also order at ${website}`;
  if (language === "ru") return `Также можно заказать здесь: ${website}`;
  if (language === "ko") return `여기에서 주문할 수도 있습니다: ${website}`;
  if (language === "zh") return `也可以在这里订购：${website}`;
  if (language === "ja") return `こちらからも注文できます: ${website}`;
  return `Сайтаас ч захиалж болно: ${website}`;
}
