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
    if (/[ӨөҮү]/.test(raw)) return "mn";
    if (/(хэд|байна|вэ|юу|байна уу|захиал|хүргэлт|өнгө|үнэ)/i.test(raw)) return "mn";
    if (/[ЫыЪъ]/.test(raw)) return "ru";
    if (/(что|это|как|сколько|есть|пожалуйста|здравствуйте|можно|хочу|цена|доставк|спасибо|почему|где)/i.test(raw)) return "ru";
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
    return /[А-Яа-яЁёӨөҮү]/.test(reply) || isLatinMongolian(reply);
  }
  if (language === "en") return /[A-Za-z]/.test(reply) && !/[А-Яа-яЁёӨөҮү\uac00-\ud7af\u3040-\u30ff\u4e00-\u9fff]/.test(reply);
  if (language === "ru") return detectCustomerLanguage(reply) === "ru";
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

const PHRASES: Record<string, Partial<Record<CustomerLanguage, string>>> = {
  "payment is made on delivery, cash or card.": {
    mn: "Төлбөрийг хүргэлт дээр бэлнээр эсвэл картаар төлнө.",
    ru: "Оплата при доставке, наличными или картой.",
    ko: "결제는 배송 시 현금 또는 카드로 합니다.",
    zh: "货到付款，可现金或刷卡。",
    ja: "支払いは配達時に現金またはカードです。",
    en: "Payment is made on delivery, cash or card.",
  },
  "city delivery is free, countryside delivery is paid by the customer.": {
    mn: "Хот дотор хүргэлт үнэгүй, орон нутгийн хүргэлтийг харилцагч төлнө.",
    ru: "Доставка по городу бесплатная, доставку в сельскую местность оплачивает покупатель.",
    ko: "시내 배송은 무료이고, 지방 배송비는 고객이 부담합니다.",
    zh: "市内配送免费，外地运费由顾客支付。",
    ja: "市内配送は無料で、地方配送はお客様負担です。",
    en: "City delivery is free, countryside delivery is paid by the customer.",
  },
};

const WORD_MAP_TO: Record<CustomerLanguage, Record<string, string>> = {
  mn: {
    yes: "тийм", comes: "байдаг", in: "", black: "хар", blue: "цэнхэр", green: "ногоон",
    and: "болон", payment: "төлбөр", delivery: "хүргэлт", cash: "бэлэн", card: "карт",
    free: "үнэгүй", countryside: "орон нутаг", customer: "харилцагч", paid: "төлнө",
    stock: "бэлэн", available: "бэлэн",
  },
  en: {},
  ru: {
    yes: "да", comes: "бывает", black: "чёрный", blue: "синий", green: "зелёный",
    and: "и", stock: "в наличии", available: "в наличии",
  },
  ko: {
    yes: "네", comes: "있습니다", black: "검정", blue: "파랑", green: "초록",
    and: "그리고", stock: "재고", available: "재고 있음", in: "", for: "",
  },
  zh: {
    yes: "是的", black: "黑色", blue: "蓝色", green: "绿色", and: "和",
    stock: "有货", available: "有货",
  },
  ja: {
    yes: "はい", black: "黒", blue: "青", green: "緑", and: "と",
    stock: "在庫", available: "在庫あり",
  },
  other: {},
};

function latinMongolianToCyrillic(reply: string) {
  return reply.replace(/\b[A-Za-z]+\b/g, (word) => {
    const mapped = normalizeCustomerText(word);
    if (!mapped || mapped === word.toLowerCase()) return word;
    if (/^[A-Z]/.test(word) && !LATIN_MN_WORDS.has(word.toLowerCase()) && !MONGOLIAN_LATIN_MARKERS.has(word.toLowerCase())) {
      return word;
    }
    return mapped;
  });
}

function translateReply(reply: string, language: CustomerLanguage, catalogNames: string[]) {
  const exact = PHRASES[reply.trim().toLowerCase()]?.[language];
  if (exact) return exact;

  const product = catalogNames.find((name) => reply.toLowerCase().includes(name.toLowerCase()))
    ?? reply.match(/\b([A-Z][A-Za-z0-9]+(?:\s+[A-Z0-9][A-Za-z0-9-]*){0,6})\b/)?.[1]
    ?? "";
  const price = reply.match(/\d{1,3}(?:[,\s]\d{3})*\s*₮/)?.[0]?.replace(/\s+/g, "") ?? "";
  const colors = ["black", "blue", "green", "white", "gold", "grey", "gray"]
    .filter((color) => new RegExp(`\\b${color}\\b`, "i").test(reply));
  if (colors.length > 0 && product) {
    const colorText = {
      mn: colors.map((color) => ({ black: "хар", blue: "цэнхэр", green: "ногоон", white: "цагаан", gold: "алт", grey: "саарал", gray: "саарал" }[color])).join(", "),
      en: colors.join(", "),
      ru: colors.map((color) => ({ black: "чёрный", blue: "синий", green: "зелёный", white: "белый", gold: "золотой", grey: "серый", gray: "серый" }[color])).join(", "),
      ko: colors.map((color) => ({ black: "검정", blue: "파랑", green: "초록", white: "흰색", gold: "금색", grey: "회색", gray: "회색" }[color])).join(", "),
      zh: colors.map((color) => ({ black: "黑色", blue: "蓝色", green: "绿色", white: "白色", gold: "金色", grey: "灰色", gray: "灰色" }[color])).join("、"),
      ja: colors.map((color) => ({ black: "黒", blue: "青", green: "緑", white: "白", gold: "金", grey: "グレー", gray: "グレー" }[color])).join("、"),
      other: colors.join(", "),
    }[language];
    if (language === "mn") return `${product} ${colorText} өнгөтэй.`;
    if (language === "ko") return `${product} 색상은 ${colorText}입니다.`;
    if (language === "ru") return `${product} бывает цветов: ${colorText}.`;
    if (language === "zh") return `${product} 有${colorText}。`;
    if (language === "ja") return `${product} は${colorText}があります。`;
    return `${product} comes in ${colorText}.`;
  }
  if (product && price && /(in stock|available|бэлэн)/i.test(reply)) {
    if (language === "ko") return `${product} 재고가 있으며 가격은 ${price}입니다.`;
    if (language === "ru") return `${product} есть в наличии, цена ${price}.`;
    if (language === "zh") return `${product} 有货，价格 ${price}。`;
    if (language === "ja") return `${product} は在庫があり、価格は ${price} です。`;
    if (language === "mn") return `${product} бэлэн, үнэ ${price}.`;
    if (language === "en") return `${product} is in stock for ${price}.`;
  }

  const protectedBits: string[] = [];
  let masked = reply;
  const protect = (value: string) => {
    const token = `__P${protectedBits.length}__`;
    protectedBits.push(value);
    masked = masked.split(value).join(token);
  };
  for (const name of [...catalogNames].sort((a, b) => b.length - a.length)) {
    if (masked.toLowerCase().includes(name.toLowerCase())) {
      const match = masked.match(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));
      if (match) protect(match[0]);
    }
  }
  for (const price of masked.match(/\d{1,3}(?:[,\s]\d{3})*\s*₮/g) ?? []) protect(price);

  const dict = WORD_MAP_TO[language] ?? {};
  let translated = masked.replace(/\b[A-Za-z']+\b/g, (word) => {
    const mapped = dict[word.toLowerCase()];
    return mapped === undefined ? word : mapped;
  });
  translated = translated.replace(/\s{2,}/g, " ").replace(/\s+([,.])/g, "$1").trim();
  protectedBits.forEach((value, index) => {
    translated = translated.replace(`__P${index}__`, value);
  });

  if (language === "ko" && /in stock|available/i.test(reply) && !/재고/.test(translated)) {
    translated = `${translated.replace(/[.]$/, "")}. 재고가 있습니다.`;
  }
  if (language === "mn" && /comes in/i.test(reply) && !/өнгө|хар|цэнхэр|ногоон/.test(translated)) {
    return reply;
  }
  if (!replyLooksLike(language, translated) && language !== "mn") {
    return translated;
  }
  return translated || reply;
}

export function rewriteReplyForLanguage(reply: string, language: CustomerLanguage, catalogNames: string[] = []) {
  if (replyLooksLike(language, reply)) {
    if (language === "mn" && isLatinMongolian(reply)) return latinMongolianToCyrillic(reply);
    return reply;
  }
  if (language === "mn" && isLatinMongolian(reply)) return latinMongolianToCyrillic(reply);
  return translateReply(reply, language, catalogNames);
}

export function rewriteReplyInMongolian(reply: string, catalogNames: string[] = []) {
  return rewriteReplyForLanguage(reply, "mn", catalogNames);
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
