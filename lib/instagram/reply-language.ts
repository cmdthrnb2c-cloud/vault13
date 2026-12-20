import { convertLatinMongolianReply, customerWroteLatin, normalizeCustomerText } from "@/lib/instagram/latin";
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
  return "Сайн байна уу.";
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
    if (isLatinMongolian(reply) && !tokens(reply).some((word) => ENGLISH_MARKERS.has(word))) return true;
    return !/\b(the|is|are|and|for|with|you|can|delivery|payment|stock|free|card|cash)\b/i.test(reply);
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

const LATIN_MN_WORDS = new Set([
  "gan", "sapfir", "shiltei", "shil", "avtomat", "kvarts", "belen", "hurgelt", "une", "hed",
]);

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
  const bare = greeting.replace(/[.]$/, "");
  if (reply.toLowerCase().startsWith(bare.toLowerCase())) return reply;
  if (language === "mn" && /^сайн байна уу/i.test(reply)) return reply;
  const withoutRepeat = stripRepeatGreeting(reply) || reply;
  return `${greeting} ${withoutRepeat}`.replace(/\s{2,}/g, " ").trim();
}

export function latinMongolianToCyrillic(reply: string) {
  return convertLatinMongolianReply(reply);
}

export function replyNeedsTranslation(reply: string, language: CustomerLanguage) {
  return !replyLooksLike(language, reply);
}

const FACT_GROUPS: { source: RegExp; kept: RegExp }[] = [
  { source: /\bblack\b|хар/i, kept: /\bblack\b|хар|검정|чёрн|黑色|黒/i },
  { source: /\bblue\b|цэнхэр/i, kept: /\bblue\b|цэнхэр|파랑|син|蓝色|青/i },
  { source: /\bgreen\b|ногоон/i, kept: /\bgreen\b|ногоон|초록|зелён|绿色|緑/i },
  { source: /\bwhite\b|цагаан/i, kept: /\bwhite\b|цагаан|흰|бел|白色|白/i },
  { source: /\b(?:in stock|available)\b|бэлэн(?:\s+байна)?/i, kept: /\b(?:in stock|available)\b|бэлэн|재고|наличи|有货|在庫/i },
  { source: /\bdelivery\b|хүргэлт/i, kept: /\bdelivery\b|хүргэлт|배송|достав|配送/i },
  { source: /\bfree\b|үнэгүй/i, kept: /\bfree\b|үнэгүй|무료|бесплат|免费|無料/i },
  { source: /\bcountryside\b|орон нутаг/i, kept: /\bcountryside\b|орон нут|지방|сельск|外地|地方/i },
  { source: /\bcargo\b|ачаа/i, kept: /\bcargo\b|ачаа|운임|груз|运费|運賃/i },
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
  return FACT_GROUPS.every((group) => !group.source.test(original) || group.kept.test(translated));
}

export function rewriteReplyForLanguage(reply: string, language: CustomerLanguage) {
  if (language === "mn" && isLatinMongolian(reply) && !tokens(reply).some((word) => ENGLISH_MARKERS.has(word))) {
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
