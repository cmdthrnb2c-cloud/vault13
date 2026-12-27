import { categories } from "../product-categories";
import { PREORDER_ARRIVAL_DAYS } from "@/lib/commerce";
import type { BotProduct } from "@/lib/instagram/catalog";
import { normalizeText } from "@/lib/instagram/catalog";
import { normalizeCustomerText } from "@/lib/instagram/latin";
import { formatMnt } from "@/lib/instagram/money";

export type FaqTopic =
  | "delivery"
  | "quality"
  | "movement"
  | "water"
  | "authenticity"
  | "warranty"
  | "payment"
  | "location";

export const OUTSIDE_A_ZONE_DELIVERY_FEE = 8000;
export const DELIVERY_ANSWER = "Хотын А бүсэд хүргэлт үнэгүй, А бүсээс гадуур 8,000₮, захиалсан өдөртөө очно. Орон нутагт унаагаар явуулна, тээврийн хөлсийг та төлнө.";

export const LOCATION_ANSWER = "Манайх одоогоор биет дэлгүүргүй. Та 5-р сургуулийн замын урд ирээд үзэж болно. Ирэхээсээ өмнө 97078707 дугаарт холбогдоорой.";

export const WARRANTY_ANSWER = "Механизм дээр 1 жил, батарей дээр 1 жилийн баталгаатай. Лац, оосорны хамгаалалтын бүрхүүл нь хэвээрээ бол 7 хоногийн дотор буцааж эсвэл сольж болно. Авсан тохиолдолд буцаалт байхгүй.";

export const OWNER_WILL_ANSWER = "Би таныг ажилтантай холболоо, хариу өгтөл түр хүлээнэ үү.";

export const GENTLE_ASK = "Аль загварыг сонирхож байна?";

export const QUALITY_GENERAL = "Манай цагнууд 904L зэвэрдэггүй ган их биетэй, Sapphire шилтэй.";

const WATCH_QUALITY = "904L зэвэрдэггүй ган их биетэй, Sapphire шилтэй. Шил нь өдөр тутмын хэрэглээ, зурааст маш тэсвэртэй, материалын хувьд ч чанартай.";

// Owner-approved product facts. Do not add stronger claims than these sentences.
export const PRODUCT_FACTS = {
  steel: "Манай цагнууд 904L зэвэрдэггүй ган их биетэй.",
  sapphire: "Sapphire шил нь өдөр тутмын хэрэглээ, зурааст маш тэсвэртэй, материалын хувьд ч чанартай.",
  automatic: "Автомат механизм бугуйн хөдөлгөөнөөр цэнэглэгддэг, батарейгүй. Зүүхгүй удаан байвал зогсож болно. Үе үе механик үзлэг хэрэгтэй.",
  quartz: "Кварц механизм батарейгаар ажилладаг, ихэвчлэн нарийвчлалтай. Батарейг солино.",
  water: "Усны хамгаалалт загвар бүрт өөр. Зөвхөн тухайн цагийн каталогийн тоог хэлнэ.",
};

export const GROUNDED_FACTS = [
  PRODUCT_FACTS.steel,
  PRODUCT_FACTS.sapphire,
  PRODUCT_FACTS.automatic,
  PRODUCT_FACTS.quartz,
  PRODUCT_FACTS.water,
  "904L зэвэрдэггүй ган is only the steel's name. Never say it never rusts, the glass never breaks, color never fades, it lasts forever, or that a watch is an official original or authentic.",
  "The only warranty is 1 year on the movement and 1 year on the battery. A return or exchange is only within 7 days, and only if the seal and the strap's protective cover are still intact. No return after they are removed. Do not state any other warranty length, repair term, or number.",
  "Only Omega Seamaster Diver 300M is confirmed automatic. Do not state the movement of any other model.",
  "Delivery is free in Ulaanbaatar's A zone and arrives the same day. Delivery outside the A zone costs 8,000₮. Countryside orders go by vehicle and the customer pays the transport fee. Never invent any other delivery fee. Payment is on delivery, cash or bank transfer. Never mention prepayment. There is no physical shop. Customers may look in front of School 5's road and must call 97078707 before coming. Authenticity has no approved answer. Never say эзэн to the customer.",
].join(" ");

const TOPICS: { id: FaqTopic; words: string[] }[] = [
  { id: "authenticity", words: ["жинхэнэ", "оригинал", "authentic", "fake", "албан"] },
  { id: "warranty", words: ["баталгаа", "гарант", "warranty", "guarantee", "garantee", "буцааж", "буцаалт", "буцаах", "сольж", "солих", "солилт", "лац", "бүрхүүл"] },
  { id: "water", words: ["усны", "ус хамгаалалт", "усанд", "water", "resistance", "усан дотор"] },
  { id: "movement", words: ["автомат", "кварц", "механизм", "automatic", "quartz", "батарей"] },
  { id: "quality", words: ["чанар", "чанартай", "чанарын", "quality", "материал", "материалатай", "904l"] },
  { id: "delivery", words: ["хүргэлт", "хүргэлттэй", "хүргэлтийн", "delivery", "shipping"] },
  { id: "location", words: ["хаана", "дэлгүүр", "дэлгүүрт", "очиж", "ирж ав", "pickup", "location", "байршил"] },
  { id: "payment", words: ["төлбөр", "төлөх", "данс", "qpay", "payment"] },
];

export const DEFAULT_PAYMENT_ACCOUNT_NUMBER = "340005005048408917";
export const DEFAULT_PAYMENT_ACCOUNT_NAME = "Мөнх-Очир Санж";
export const DEFAULT_PAYMENT_BANK_NAME = "Хаан банк";
export const ORDER_WEBSITE = "https://vault13-six.vercel.app/watches";
export const WEBSITE_QPAY_URL = ORDER_WEBSITE;
export const SOFT_ORDER_CTA = "Та захиалах бол хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй.";
export const DIRECT_ADDRESS_ASK = "Хүргүүлэх хаяг, утасны дугаараа үлдээгээрэй.";
export const ORDER_SITE_LINE = `Сайтаас ч захиалж болно: ${ORDER_WEBSITE}`;

export function paymentDetails() {
  return {
    number: process.env.PAYMENT_ACCOUNT_NUMBER?.trim() || DEFAULT_PAYMENT_ACCOUNT_NUMBER,
    name: process.env.PAYMENT_ACCOUNT_NAME?.trim() || DEFAULT_PAYMENT_ACCOUNT_NAME,
    bank: process.env.PAYMENT_BANK_NAME?.trim() || DEFAULT_PAYMENT_BANK_NAME,
  };
}

export function chatPaymentLine() {
  const { number, name, bank } = paymentDetails();
  return `Хүргэлт дээр төлнө, бэлнээр эсвэл дансаар. ${bank}, данс ${number}, ${name}.`;
}

export function expressPaymentLine() {
  return "Хүргэлт дээр төлнө, бэлнээр эсвэл дансаар.";
}

export function deliveryChoice(text: string): "regular" | "express" | null {
  const normalized = normalizeText(normalizeCustomerText(text));
  if (!normalized) return null;
  if (/шуурхай/.test(normalized) || normalized === "2") return "express";
  if (/энгийн|компани/.test(normalized) || normalized === "1") return "regular";
  return null;
}

export function paymentReply() {
  const { number, name, bank } = paymentDetails();
  return `Хүргэлт дээр төлнө, бэлнээр эсвэл дансаар. ${bank}, данс ${number}, ${name}. Сайтаас QPay: ${WEBSITE_QPAY_URL}.`;
}

export function sellerFactSheet(products: { name: string; price: number; stock: number }[]) {
  return [
    DELIVERY_ANSWER,
    expressPaymentLine(),
    LOCATION_ANSWER,
    WARRANTY_ANSWER,
    QUALITY_GENERAL.replace(/\n+/g, " "),
    paymentReply(),
    `Урьдчилсан захиалга ${PREORDER_ARRIVAL_DAYS}.`,
    ...products.map((product) =>
      `«${product.name}» үнэ ${product.price} (${formatMnt(product.price)}), үлдэгдэл ${product.stock}.`
    ),
  ].join("\n");
}

export type ReplyFacts = {
  prices: number[];
  stocks: number[];
  phones: string[];
  accounts: string[];
};

function parseAmount(raw: string) {
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return null;
  const value = Number(digits);
  return Number.isSafeInteger(value) ? value : null;
}

function mentionedPrices(text: string) {
  const found: number[] = [];
  for (const match of text.matchAll(/(?:^|[^\d])(\d{1,3}(?:[\s,.'’\u00a0\u202f]\d{3})+|\d+)\s*(?:₮|төгрөг|төг\b|tugrik)/gi)) {
    const value = parseAmount(match[1] ?? "");
    if (value) found.push(value);
  }
  for (const match of text.matchAll(/(\d[\d\s,.'’\u00a0\u202f]*)\s*мянга/gi)) {
    const value = parseAmount(match[1] ?? "");
    if (value) found.push(value * 1000);
  }
  return found;
}

function mentionedStocks(text: string) {
  const found: number[] = [];
  for (const match of text.matchAll(/(\d+)\s*ширхэг|үлдэгдэл(?:\s+\S+){0,2}\s*(\d+)/gi)) {
    const value = Number(match[1] ?? match[2]);
    if (Number.isSafeInteger(value)) found.push(value);
  }
  return found;
}

export function aiReplyRejection(reply: string, allowed: ReplyFacts) {
  const text = reply.trim();
  if (!text) return "empty";
  if (hasForbiddenClaim(text)) return "forbidden_claim";
  for (const price of mentionedPrices(text)) {
    if (!allowed.prices.includes(price)) return `price:${price}`;
  }
  for (const stock of mentionedStocks(text)) {
    if (!allowed.stocks.includes(stock)) return `stock:${stock}`;
  }
  const contacts = text.match(/\d{8,}/g) ?? [];
  for (const contact of contacts) {
    if (allowed.phones.includes(contact) || allowed.accounts.includes(contact)) continue;
    return contact.length >= 10 ? `account:${contact}` : `phone:${contact}`;
  }
  return null;
}

const FORBIDDEN = [
  /бүрэн\s*ус/i,
  /ус\s*нэвтрэхгүй/i,
  /waterproof/i,
  /хэзээ\s*ч\s*зэвэр/i,
  /хэзээ\s*ч\s*хагар/i,
  /хагардаггүй/i,
  /бүдгэрдэггүй/i,
  /өнгө\s*гардаггүй/i,
  /насан\s*турш/i,
  /хэзээ\s*ч\s*эвдэр/i,
  /эвдэрдэггүй/i,
  /албан\s*ёсны/i,
  /оригинал/i,
  /authentic/i,
  /засварын\s*нөхцөл/i,
  /засвар/i,
];

export function hasForbiddenClaim(text: string) {
  if (FORBIDDEN.some((pattern) => pattern.test(text))) return true;
  return /зэвэрдэггүй(?!\s*ган)/i.test(text);
}

export function matchTopic(text: string): FaqTopic | null {
  const normalized = normalizeText(text);
  if (!normalized) return null;
  return TOPICS.find((topic) => topic.words.some((word) => normalized.includes(normalizeText(word))))?.id ?? null;
}

export function movementOf(product: BotProduct | null) {
  const description = product?.description.toLowerCase() ?? "";
  if (/автомат|automatic/.test(description)) return "automatic" as const;
  if (/кварц|quartz/.test(description)) return "quartz" as const;
  return null;
}

export function qualityReply(product: BotProduct | null) {
  if (!product) return QUALITY_GENERAL;
  if (!categories(product.category).includes("WATCHES")) {
    return `«${product.name}» захиалах уу, хүргэлтээр авах уу?`;
  }
  return `«${product.name}» ${WATCH_QUALITY}`;
}

export function isOmegaWatch(name: string | null | undefined) {
  return /omega|seamaster|омега|симастер|diver|дайвер/i.test(name ?? "");
}

export function movementReply(product: BotProduct | null) {
  if (product && isOmegaWatch(product.name)) {
    return {
      reply: `«${product.name}» автомат. Бугуйн хөдөлгөөнөөр цэнэглэгддэг, батарейгүй.`,
      handoff: false,
    };
  }
  if (product && /casio|касио/i.test(product.name)) {
    return { reply: `«${product.name}» кварц. Батарейгаар ажилладаг.`, handoff: false };
  }
  if (product && /\bboss\b|босс/i.test(product.name)) {
    return { reply: `«${product.name}» кварц. Батарейгаар ажилладаг.`, handoff: false };
  }
  return { reply: OWNER_WILL_ANSWER, handoff: true };
}

export function waterReply(product: BotProduct | null) {
  const meters = product?.description.match(
    /(?:усны хамгаалалт(?:тай)?[^.\n]{0,24}?(\d+)\s*м|(\d+)\s*м[^.\n]{0,24}?усны хамгаалалт)/i,
  );
  if (product && meters) {
    return { handoff: false, needsFollowup: false, reply: `«${product.name}» ${meters[1] ?? meters[2]}м усны хамгаалалттай.` };
  }
  return {
    handoff: false,
    needsFollowup: !product,
    reply: product
      ? `«${product.name}»-ийн усны хамгаалалтын үзүүлэлт каталогт алга. Усанд зүүж болох эсэхийг баттай хэлэхгүй.`
      : `Ямар загварын цаг вэ? Усны хамгаалалт загвар бүрт өөр тул загварын нэрийг хэлбэл шалгаж өгье.`,
  };
}

// Kept so older imports still see which topics have a fixed approved sentence.
export const FAQ = [
  { id: "delivery" as const, answer: DELIVERY_ANSWER },
  { id: "location" as const, answer: LOCATION_ANSWER },
  { id: "quality" as const, answer: PRODUCT_FACTS.steel },
  { id: "warranty" as const, answer: WARRANTY_ANSWER },
  { id: "authenticity" as const, answer: null },
  { id: "payment" as const, answer: "QPay on the website, bank transfer for chat orders." },
];
