import type { BotProduct, BotVariant } from "./catalog";
import { asksPhotoOrVideo } from "./handoff-policy";
import { normalizeCustomerText } from "./latin";
import { ensureOpeningGreeting, replyLanguageForChat, type CustomerLanguage } from "./reply-language";
import type { sellerContext } from "./seller-context";
import type { ConversationContext, ConversationTurn } from "./types";

type RequestKind = "image" | "video" | "both";
type Selection = ReturnType<typeof sellerContext>;
export type SellerMedia = { images: string[]; videos: string[] };

export const MEDIA_OFFER_QUESTION = "Бодит зураг, видеог нь явуулах уу?";

function requested(text: string, selection: Selection): RequestKind | null {
  if (asksPhotoOrVideo(text)) {
    const photo = /зураг|зург|zura?g|photo|picture/i.test(text);
    const video = /бичлэг|видео|video|bichleg/i.test(text);
    return video ? photo ? "both" : "video" : "image";
  }
  const pending = selection.current.confirmed.requestedMedia;
  if (!selection.specified || /[?？]|үнэ|хэд|авъя|захиал|une|hed|awya|хэрэггүй|байя/i.test(text)) return null;
  return pending === "image" || pending === "video" || pending === "both" ? pending : null;
}

function publicMedia(urls: string[]) {
  return [...new Set(urls.map(url => url.trim()).filter(url => {
    if (!/^https:\/\/\S+$/i.test(url) || !URL.canParse(url)) return false;
    const parsed = new URL(url);
    return !parsed.username && !parsed.password && !/^(?:localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|\[)/i.test(parsed.hostname);
  }))];
}

export function catalogMediaUrls(product: BotProduct, variant?: BotVariant) {
  const images = publicMedia([
    ...(variant?.images ?? []),
    ...product.images,
    product.image,
    ...product.variants.flatMap((item) => item.images),
  ]);
  const videos = publicMedia(product.videos ?? []);
  return { images, videos };
}

export function productHasCatalogMedia(product: BotProduct, variant?: BotVariant) {
  const media = catalogMediaUrls(product, variant);
  return media.images.length > 0 || media.videos.length > 0;
}

export function sendableMediaKind(product: BotProduct, variant: BotVariant | undefined, selectedColor?: string): RequestKind | null {
  const specific = product.variants.length > 1 || Boolean(selectedColor && variant);
  const images = publicMedia(specific
    ? variant?.images ?? []
    : [...(variant?.images ?? []), ...product.images, product.image]);
  const videos = product.variants.length > 1 ? [] : publicMedia(product.videos ?? []);
  if (images.length && videos.length) return "both";
  if (images.length) return "image";
  if (videos.length) return "video";
  return productHasCatalogMedia(product, variant) ? "both" : null;
}

export function mediaRequestText(kind: RequestKind) {
  if (kind === "video") return "бичлэг явуул";
  if (kind === "both") return "зураг бичлэг явуул";
  return "зураг явуул";
}

export function replyHasMediaOffer(reply: string) {
  return reply.includes(MEDIA_OFFER_QUESTION);
}

export function mediaOfferAlreadyAsked(turns: ConversationTurn[], context?: ConversationContext) {
  return context?.confirmed.mediaOfferAsked === 1
    || turns.some((turn) => turn.role === "bot" && replyHasMediaOffer(turn.text));
}

export function mediaAlreadySentInChat(turns: ConversationTurn[], context?: ConversationContext) {
  return context?.lastIntent === "pictures"
    || turns.some((turn) => turn.role === "bot" && /загварын бодит (?:зураг|бичлэг)/.test(turn.text));
}

export function lastBotAskedMediaOffer(turns: ConversationTurn[], context?: ConversationContext) {
  const lastBot = [...turns].reverse().find((turn) => turn.role === "bot");
  if (lastBot && replyHasMediaOffer(lastBot.text)) return true;
  return context?.confirmed.mediaOfferPending === 1;
}

const MEDIA_OFFER_YES = new Set([
  "tiim", "tiim ee", "tiimee", "tiim shuu", "тийм", "тийм ээ", "тиймээ", "тийм шүү",
  "za", "za aa", "за", "за аа", "ok", "okay", "ок",
  "yavuul", "yawuul", "ywuul", "явуул", "явуулаарай", "явуулаач",
  "za yavuul", "за явуул", "tiim yavuul", "тийм явуул",
  "hu", "hö", "хө", "хү", "болно", "болно оо", "bolno", "bolno oo",
]);

export function customerAcceptsMediaOffer(text: string) {
  const canonical = text
    .toLowerCase()
    .replace(/[“”«»"'’!?.,…]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!canonical || /[?？]/.test(text) || /(?:^|\s)(?:уу|үү)$/.test(canonical)) return false;
  const spoken = normalizeCustomerText(text);
  if (/(?:авъя|авья|авмаар|захиал|buy|хаяг|утас|үнэ|хэд)/.test(`${canonical} ${spoken}`)) return false;
  return MEDIA_OFFER_YES.has(canonical) || MEDIA_OFFER_YES.has(spoken);
}

const mediaCopy: Record<CustomerLanguage, [string, string, string]> = {
  mn: ["Аль загварыг хармаар байна вэ?", "Аль өнгийг нь хармаар байна вэ?", "Манай каталогийн зураг."],
  en: ["Which model would you like to see?", "Which color would you like to see?", "From our catalog."],
  other: ["Which model would you like to see?", "Which color would you like to see?", "From our catalog."],
  ru: ["Какую модель хотите посмотреть?", "Какой цвет хотите посмотреть?", "Из нашего каталога."],
  ko: ["어떤 모델을 보고 싶으세요?", "어떤 색상을 보고 싶으세요?", "저희 카탈로그입니다."],
  ja: ["どのモデルをご覧になりたいですか？", "どの色をご覧になりたいですか？", "カタログからのご紹介です。"],
  zh: ["您想看哪个款式？", "您想看哪种颜色？", "来自我们的商品目录。"],
};

// Only a live catalog row can supply a URL. Never accept links from Grok, a
// customer, the last image, or another variant as a substitute.
export function catalogMediaReply(text: string, selection: Selection, turns: ConversationTurn[]) {
  const kind = requested(text, selection);
  const { current, product, variant, ambiguousColor } = selection;
  delete current.confirmed.requestedMedia;
  if (!kind) return null;
  const language = replyLanguageForChat(text, turns);
  const copy = mediaCopy[language];
  const greet = (line: string) => ensureOpeningGreeting(line, language, turns);
  if (!product || ambiguousColor || selection.unexplained) {
    current.confirmed.requestedMedia = kind;
    return { reply: greet(!product || selection.unexplained ? copy[0] : copy[1]) };
  }
  const specific = product.variants.length > 1 || Boolean(current.selectedColor && variant);
  const images = kind === "video" ? [] : publicMedia(specific
    ? variant?.images ?? []
    : [...(variant?.images ?? []), ...product.images, product.image]).slice(0, 2);
  // Product-level videos have no color metadata.
  const videos = kind === "image" || product.variants.length > 1 ? [] : publicMedia(product.videos ?? []).slice(0, 1);
  if ((kind !== "video" && !images.length) || (kind !== "image" && !videos.length)) {
    return { missing: true as const };
  }
  const label = product.name + (variant ? " · " + variant.color : "");
  const detail = language === "mn" ? (kind === "both" ? "бодит зураг, бичлэг" : kind === "video" ? "бодит бичлэг" : "бодит зураг") : copy[2];
  return { reply: greet(language === "mn" ? label + " загварын " + detail + " 😊" : label + ". " + detail),
    media: { images, videos } };
}
