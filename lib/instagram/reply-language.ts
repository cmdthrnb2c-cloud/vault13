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
  const bare = greeting.replace(/[.]$/, "");
  if (reply.toLowerCase().startsWith(bare.toLowerCase())) return reply;
  if (language === "mn" && /^сайн байна уу/i.test(reply)) return reply;
  const withoutRepeat = stripRepeatGreeting(reply) || reply;
  return `${greeting} ${withoutRepeat}`.replace(/\s{2,}/g, " ").trim();
}

type ReplyFacts = {
  products: string[];
  prices: string[];
  inStock: boolean;
  outOfStock: boolean;
  delivery: boolean;
};

function extractReplyFacts(reply: string, catalogNames: string[] = []): ReplyFacts {
  const products = catalogNames.filter((name) => reply.toLowerCase().includes(name.toLowerCase()));
  if (products.length === 0) {
    const named = reply.match(/\b([A-Z][A-Za-z0-9]+(?:[\s-][A-Z0-9][A-Za-z0-9-]*){0,7})\b/);
    if (named?.[1] && !/^(Yes|No|Hello|Hi|The|City|Please)$/i.test(named[1])) products.push(named[1]);
  }
  const prices = [...reply.matchAll(/\d{1,3}(?:[,\s]\d{3})*\s*₮/g)].map((match) => match[0].replace(/\s+/g, ""));
  return {
    products,
    prices,
    inStock: /(бэлэн|in stock|available|в наличии|재고|有货|在庫)/i.test(reply),
    outOfStock: /(дууссан|out of stock|sold out|нет в наличии)/i.test(reply),
    delivery: /(хүргэлт|delivery|shipping|доставк)/i.test(reply),
  };
}

function composeLocalizedReply(language: CustomerLanguage, facts: ReplyFacts) {
  const product = facts.products[0] ?? "";
  const price = facts.prices[0] ?? "";
  const head = [product, price].filter(Boolean).join(" ");
  if (language === "mn") {
    if (facts.delivery && !head) return "Хот дотор хүргэлт үнэгүй, захиалсан өдөртөө очно.";
    if (facts.outOfStock) return `${head ? `${head}. ` : ""}Одоогоор дууссан.`.trim();
    if (facts.inStock) return `${head ? `${head}, ` : ""}бэлэн байна.`.trim();
    if (head) return `${head}.`;
    return "Хариултыг монголоор хэлье.";
  }
  if (language === "ru") {
    if (facts.delivery && !head) return "Доставка по городу бесплатная, в день заказа.";
    if (facts.outOfStock) return `${head ? `${head}. ` : ""}Сейчас нет в наличии.`.trim();
    if (facts.inStock) return `${head ? `${head}, ` : ""}есть в наличии.`.trim();
    if (head) return `${head}.`;
    return "Отвечу на русском.";
  }
  if (language === "ko") {
    if (facts.delivery && !head) return "시내 배송은 무료이며 주문 당일 도착합니다.";
    if (facts.outOfStock) return `${head ? `${head}. ` : ""}현재 품절입니다.`.trim();
    if (facts.inStock) return `${head ? `${head}, ` : ""}재고가 있습니다.`.trim();
    if (head) return `${head}.`;
    return "한국어로 답변드리겠습니다.";
  }
  if (language === "zh") {
    if (facts.delivery && !head) return "市内免费配送，订购当天送达。";
    if (facts.outOfStock) return `${head ? `${head}. ` : ""}目前缺货。`.trim();
    if (facts.inStock) return `${head ? `${head}, ` : ""}有货。`.trim();
    if (head) return `${head}.`;
    return "我会用中文回复。";
  }
  if (language === "ja") {
    if (facts.delivery && !head) return "市内配送は無料で、注文当日に届きます。";
    if (facts.outOfStock) return `${head ? `${head}. ` : ""}現在在庫切れです。`.trim();
    if (facts.inStock) return `${head ? `${head}, ` : ""}在庫があります。`.trim();
    if (head) return `${head}.`;
    return "日本語でお答えします。";
  }
  if (facts.delivery && !head) return "City delivery is free and arrives the same day.";
  if (facts.outOfStock) return `${head ? `${head}. ` : ""}It is currently out of stock.`.trim();
  if (facts.inStock) return `${head ? `${head}, ` : ""}it is in stock.`.trim();
  if (head) return `${head}.`;
  return "I will answer in English.";
}

export function rewriteReplyForLanguage(reply: string, language: CustomerLanguage, catalogNames: string[] = []) {
  if (language === "mn" && /[А-Яа-яЁёӨөҮү]/.test(reply)) return reply;
  if (language !== "mn" && replyLooksLike(language, reply) && !/[А-Яа-яЁёӨөҮү]/.test(reply)) return reply;
  const facts = extractReplyFacts(reply, catalogNames);
  const composed = composeLocalizedReply(language, facts);
  for (const price of facts.prices) {
    if (!composed.includes(price) && !composed.includes(price.replace("₮", " ₮"))) {
      return `${composed.replace(/[.]$/, "")} ${price}.`;
    }
  }
  for (const product of facts.products) {
    if (!composed.toLowerCase().includes(product.toLowerCase())) {
      return `${product}. ${composed}`;
    }
  }
  return composed;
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
