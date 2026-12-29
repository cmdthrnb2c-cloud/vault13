import { searchCatalog, type BotProduct } from "@/lib/instagram/catalog";
import { isDanglingWatchReference } from "@/lib/instagram/burst";
import { matchTopic } from "@/lib/instagram/faq";
import { normalizeCustomerText } from "@/lib/instagram/latin";
import { matchFallbackPrice, matchStoreFact } from "@/lib/instagram/store-facts";

export const ASK_WHICH_PRODUCT = "Сайн байна уу, та аль загварын бүтээгдэхүүн сонирхож байгаа вэ?";

const GENERIC_AD_PROMPTS = [
  /^can i learn more about (?:your|the|this) (?:business|store|shop|brand)$/,
  /^can you (?:check|tell me) the price of a product$/,
  /^can i get more (?:info|information)(?: on this)?$/,
  /^tell me more about (?:your|this) (?:business|store|shop)$/,
  /^i(?:'|’)d like to (?:learn|know) more(?: about (?:your|this) (?:business|store))?$/,
  /^i would like to (?:learn|know) more(?: about (?:your|this) (?:business|store))?$/,
  /^learn more about (?:your|the) (?:business|store|shop)$/,
];

function canonicalPrompt(text: string) {
  return text
    .toLowerCase()
    .replace(/[“”«»"'’]/g, "")
    .replace(/[!?.…,]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isGenericAdPrompt(text: string) {
  const canonical = canonicalPrompt(text);
  if (!canonical) return false;
  return GENERIC_AD_PROMPTS.some((pattern) => pattern.test(canonical));
}

export function customerWillDecideLater(text: string) {
  const message = canonicalPrompt(text);
  return /^(?:(?:за|za|ок|ok|тэгье|баярлалаа|bayrlalaa)[, ]+)*(?:(?:би |bi )?(?:бод(?:ож|оод)(?: байгаад)? (?:хэлье|хэле|хэлий|үзье|үзий|шийдье)|bod(?:oj|ood)(?: b(?:ai)?gaad)? (?:hel(?:y|ye|ie|ii)|uzy|uzii)|(?:дараа|эргэж|эргээд|сүүлд) (?:холбогд(?:ъё|ъе|ъёо|оё|ий|ъю|но)|бичье|хэлье)|(?:ergeed|ergej|daraa) (?:holbogd(?:y|yo|ii|ono)|bichy|hely)))(?: (?:ээ|аа|ee|aa|баярлалаа|bayrlalaa))?$/i.test(message);
}

export function customerExplicitlyWantsStaff(text: string) {
  if (customerWillDecideLater(text)) return false;
  const spoken = normalizeCustomerText(text);
  const blob = `${spoken}\n${text.toLowerCase()}`;
  return /(ажилтантай\s*(?:ярь|холбог|уулз)|ajiltan(?:tai)?\s*yar|хүнтэй|хүнээр|эзэнтэй|оператор|operator|менежер|real person|холбогд|холбооч|speak to|talk to (?:a )?(?:human|person|someone|staff)|human agent)/.test(blob);
}

export function asksMovement(text: string) {
  return /(механизм|автомат|кварц|automatic|quartz|movement)/.test(normalizeCustomerText(text));
}

export function asksUnconfirmedMovement(text: string, hint: string | null = null) {
  if (!asksMovement(text)) return false;
  const blob = `${normalizeCustomerText(text)} ${normalizeCustomerText(hint ?? "")}`.toLowerCase();
  const other = /rolex|ролекс|tissot|тиссо|тиссот|tomi|томи|\bprx\b|прх|submariner|субмаринер|datejust|gmt|pepsi|yacht|ferrari|patek/.test(blob);
  if (other) return true;
  const confirmed = /omega|seamaster|омега|симастер|casio|касио|\bboss\b|босс/.test(blob);
  return !confirmed;
}

export function asksAuthenticity(text: string) {
  const spoken = normalizeCustomerText(text);
  const blob = `${spoken}\n${text.toLowerCase()}`;
  return /(жинхэнэ|оригинал|хулхи|хуулбар|реплика|\b(?:replica|orig|original|hulhi|hualbar|huulbar)\b|authentic|албан\s*ёсны|\bfake\b|is it real)/.test(blob);
}

export function asksComplaint(text: string) {
  const spoken = normalizeCustomerText(text);
  const blob = `${spoken}\n${text.toLowerCase()}`;
  return /(гомдол|эвдэр|хагар|ажиллахгүй|буруу ирсэн|буруу бараа|гэмт|damaged|complaint|not working|broken|고장|불량| сломан|не работает|坏了|故障|壊れ)/.test(blob)
    || /(고장났|고장 났)/.test(text);
}

export function asksDamagedItem(text: string) {
  const spoken = normalizeCustomerText(text);
  const blob = `${spoken}\n${text.toLowerCase()}`;
  return /(эвдэр|эвдэрсэн|хагар|гэмт|гэмтэл|ажиллахгүй|evder|gemt|hagar|damaged|broken|not working)/.test(blob);
}

export function isPhotoPurchase(text: string) {
  const spoken = normalizeCustomerText(text);
  const blob = `${spoken}\n${text.toLowerCase()}`;
  return /(энэ|ene|this).{0,28}(зураг|зургаа|photo|picture).{0,28}(авъя|авья|авмаар|захиал|buy)/.test(blob)
    || /(зураг дээрх|дээрхийг).{0,16}(авъя|авья|авмаар|захиал|buy)/.test(blob);
}

export function asksPhotoOrVideo(text: string) {
  const spoken = normalizeCustomerText(text);
  const blob = `${spoken}\n${text.toLowerCase()}`;
  if (isPhotoPurchase(text) || /(?:битгий|хэрэггүй|явуулахгүй|явуулсан|явууллаа|явуулах уу|илгээсэн|do not send|dont send)/.test(blob)) return false;
  return /(?:zurag|zurg|bichleg|video|zurgaa).{0,24}(?:y[awvu]+l|ilge|uzuul|bnu|bna uu|bn uu|har[yi])/.test(blob)
    || /(?:зураг|зургийг|бичлэг|видео).{0,12}(?:байна уу|бий юу|харъя|харж бол|үзье|үзэж бол)/.test(blob)
    || /^(?:зураг|бичлэг|видео|zurag|bichleg|video|photo|picture)$/i.test(canonicalPrompt(text))
    || /(зураг|зургаа|бичлэг|видео).{0,24}(явуул|илгээ|үзүүл|явуулаач)/.test(blob)
    || /(явуул|илгээ|үзүүл).{0,24}(зураг|бичлэг|видео)/.test(blob)
    || /(send|show).{0,24}(photo|photos|picture|pictures|video|videos)/.test(blob)
    || /(photo|photos|picture|pictures|video|videos).{0,24}(send|show|please)/.test(blob)
    || /(нэмэлт|бодит)\s+(зураг|бичлэг|видео)/.test(blob)
    || /more (?:photos|pictures|videos)/.test(blob);
}

export function asksReturn(text: string) {
  const spoken = normalizeCustomerText(text);
  const blob = `${spoken}\n${text.toLowerCase()}`;
  return /(буцаалт|буцаах уу|буцааж болох|буцааж өг|буцаамаар|бараагаа буцаа|return (?:this|it|the)|want to return|can i return|\breturn\b)/.test(blob);
}

export function asksExchange(text: string) {
  const spoken = normalizeCustomerText(text);
  const blob = `${spoken}\n${text.toLowerCase()}`;
  if (/(өнгө|өнгөө|өнгөөр|оосор|strap|color)/.test(blob) && /(соль|солих|солиул|солимоор|солиулмаар|change)/.test(blob)) {
    return false;
  }
  return /(солилцоо|солилт|бараагаа соли|бараа соли|exchange|солиулж өг|солиулмаар|солимоор|авсан цагаа соли)/.test(blob)
    || (/(сольж болох|солих уу|солью)/.test(blob) && !/(өнгө|өнгөө|оосор|strap|color)/.test(blob));
}

export function asksRefund(text: string) {
  const spoken = normalizeCustomerText(text);
  const blob = `${spoken}\n${text.toLowerCase()}`;
  return /(нөхөн\s*төлбөр|мөнгөө буцаа|refund)/.test(blob);
}

export function asksPaymentDiscrepancy(text: string) {
  const spoken = normalizeCustomerText(text);
  const blob = `${spoken}\n${text.toLowerCase()}`;
  return /(төлбөр.*(зөр|буруу|ороогүй|дутуу)|payment.*(discrepan|mismatch|wrong|missing)|мөнгө.*(ороогүй|дутуу)|төлсөн.*(гэсэн|боловч)|paid but)/.test(blob);
}

const PURCHASE_STOP = new Set([
  "авъя", "авья", "авмаар", "захиалъя", "захиална", "захиалая", "buy", "want", "watch", "watches",
  "the", "this", "that", "one", "please", "цаг", "цагууд", "энэ", "нэг", "ширхэг", "бэлэн",
  "black", "white", "blue", "green", "gold", "хар", "цагаан", "цэнхэр", "ногоон", "алт",
  "i", "to", "a", "an", "for", "me", "your", "product", "more", "about", "business", "learn",
  "price", "check", "can", "you", "зураг", "зургаа", "дээрхийг", "дээрх", "photo", "picture",
  "pictures", "video", "бичлэг",
]);

export function asksUnknownPurchase(text: string, catalog: BotProduct[]) {
  const spoken = normalizeCustomerText(text);
  const raw = text.toLowerCase();
  if (!/(авъя|авья|авмаар|захиалъя|захиална|захиалая|\bbuy\b|i want to buy)/.test(`${spoken}\n${raw}`)) {
    return false;
  }
  if (isPhotoPurchase(text)) return false;
  if (matchFallbackPrice(text) || matchStoreFact(spoken)) return false;
  if (searchCatalog(catalog, { query: text }).length > 0) return false;
  return spoken.split(" ").some((token) => token.length >= 4 && !PURCHASE_STOP.has(token) && !/^\d+$/.test(token));
}

export function namedOutOfStock(text: string, catalog: BotProduct[]) {
  const hits = searchCatalog(catalog, { query: text });
  if (hits.length !== 1) return false;
  const product = catalog.find((item) => item.id === hits[0].id);
  return Boolean(product && product.stock <= 0);
}

function namesKnownWatch(text: string) {
  const spoken = normalizeCustomerText(text);
  if (matchStoreFact(spoken) || matchFallbackPrice(text) || matchFallbackPrice(spoken)) return true;
  return /rolex|omega|tissot|casio|tomi|boss|prx|submariner|seamaster|ролекс|омега|тиссот|касио|томи|босс/.test(spoken);
}

export function isUnclearCustomerMessage(text: string) {
  if (isGenericAdPrompt(text)) return true;
  const spoken = normalizeCustomerText(text).replace(/\s+/g, " ").trim();
  if (!spoken) return /[?？!]/.test(text);
  if (customerExplicitlyWantsStaff(text)) return false;
  if (isDanglingWatchReference(text)) return false;
  if (namesKnownWatch(text)) return false;
  if (
    asksMovement(text)
    || asksAuthenticity(text)
    || asksComplaint(text)
    || asksPhotoOrVideo(text)
    || asksReturn(text)
    || asksExchange(text)
    || asksRefund(text)
    || asksPaymentDiscrepancy(text)
  ) return false;
  const topic = matchTopic(spoken);
  if (topic && topic !== "authenticity" && topic !== "movement") return false;
  if (/^(hi|hello|hey|yo|сайн|сайн уу|сайн байна уу|sain|sain uu|sain baina uu|мэнд|менд|ok|okay|юу|what|hi there|hello there)$/.test(spoken)) {
    return true;
  }
  if (spoken.length <= 2) return true;
  if (/^(?:can i|can you|could you|i want to know|tell me more|learn more|more info|what do you|do you sell)/.test(spoken)) {
    return true;
  }
  if (/^(?:can i|can you|could you|i want to know|tell me more|learn more|more info|what do you|do you sell)/.test(canonicalPrompt(text))) {
    return true;
  }
  return false;
}

export function isAgreedStaffCase(text: string, catalog: BotProduct[] = [], hint: string | null = null) {
  return asksAuthenticity(text)
    || asksComplaint(text)
    || asksUnconfirmedMovement(text, hint)
    || asksUnknownPurchase(text, catalog)
    || namedOutOfStock(text, catalog)
    || asksPhotoOrVideo(text)
    || asksReturn(text)
    || asksExchange(text)
    || asksRefund(text)
    || asksPaymentDiscrepancy(text);
}
