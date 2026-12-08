import type { BotProduct } from "@/lib/instagram/catalog";
import { normalizeText } from "@/lib/instagram/catalog";

export type FaqTopic =
  | "delivery"
  | "quality"
  | "movement"
  | "water"
  | "authenticity"
  | "warranty"
  | "payment";

export const DELIVERY_ANSWER = "Энгийн хүргэлт: Улаанбаатар дотор үнэгүй, захиалсан өдөртөө, компаниар, урьдчилгаатай. Шуурхай хүргэлт: эзэн өөрөө, 15,000₮, 30 минутаас 2 цаг. Орон нутгийн унаанд тавьж явуулна.";

export const OWNER_WILL_ANSWER = "Энийг эзэн тодорхой хэлж өгнө, удахгүй холбогдоно.";

export const GENTLE_ASK = "Аль загварыг сонирхож байна?";

// Owner-approved product facts. Do not add stronger claims than these sentences.
export const PRODUCT_FACTS = {
  steel: "Металл цаг 904L ган. Хөлс, чийгэнд тэсвэртэй, өнгөлгөө сайтай. Зөв арчилгаа хэрэгтэй.",
  sapphire: "Бүх цагны шил Sapphire Crystal. Mohs 9, өдөр тутмын зураасанд тэсвэртэй, эрдэс шилнээс хатуу. Хүчтэй цохилтод хагарч болно.",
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
  "Never say fully waterproof, never rusts, the glass never breaks, color never fades, lifetime or never breaks, official original, authentic, or any warranty or repair terms.",
  "Regular delivery by the company requires prepayment. Do not state whether express delivery requires prepayment. Warranty and authenticity have no approved answer.",
].join(" ");

const TOPICS: { id: FaqTopic; words: string[] }[] = [
  { id: "water", words: ["усны", "ус хамгаалалт", "water", "resistance", "усан дотор"] },
  { id: "movement", words: ["автомат", "кварц", "механизм", "automatic", "quartz", "батарей"] },
  { id: "quality", words: ["чанар", "чанартай", "чанарын", "quality", "материал", "материалатай", "904l"] },
  { id: "delivery", words: ["хүргэлт", "хүргэлттэй", "хүргэлтийн", "delivery", "shipping"] },
  { id: "warranty", words: ["баталгаа", "гарант", "warranty", "guarantee"] },
  { id: "authenticity", words: ["жинхэнэ", "оригинал", "authentic", "fake"] },
  { id: "payment", words: ["төлбөр", "төлөх", "данс", "qpay", "payment"] },
];

export const DEFAULT_PAYMENT_ACCOUNT_NUMBER = "340005005048408917";
export const DEFAULT_PAYMENT_ACCOUNT_NAME = "Мөнх-Очир Санж";
export const DEFAULT_PAYMENT_BANK_NAME = "Хаан банк";
export const WEBSITE_QPAY_URL = "https://vault13-six.vercel.app/watches";

export function paymentDetails() {
  return {
    number: process.env.PAYMENT_ACCOUNT_NUMBER?.trim() || DEFAULT_PAYMENT_ACCOUNT_NUMBER,
    name: process.env.PAYMENT_ACCOUNT_NAME?.trim() || DEFAULT_PAYMENT_ACCOUNT_NAME,
    bank: process.env.PAYMENT_BANK_NAME?.trim() || DEFAULT_PAYMENT_BANK_NAME,
  };
}

export function chatPaymentLine() {
  const { number, name, bank } = paymentDetails();
  return `Энгийн хүргэлтэд урьдчилгаа: ${bank}, данс ${number}, ${name}.`;
}

export function paymentReply() {
  return `Сайтаас захиалбал QPay-ээр төлнө: ${WEBSITE_QPAY_URL}. Чатаас захиалбал ${chatPaymentLine()}`;
}

const FORBIDDEN = [
  /бүрэн\s*ус/i,
  /ус\s*нэвтрэхгүй/i,
  /waterproof/i,
  /хэзээ\s*ч\s*зэвэр/i,
  /зэвэрдэггүй/i,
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
  /баталгаа/i,
  /warranty/i,
  /guarantee/i,
  /засварын\s*нөхцөл/i,
];

export function hasForbiddenClaim(text: string) {
  return FORBIDDEN.some((pattern) => pattern.test(text));
}

export function matchTopic(text: string): FaqTopic | null {
  const normalized = normalizeText(text);
  if (!normalized) return null;
  return TOPICS.find((topic) => topic.words.some((word) => normalized.includes(normalizeText(word))))?.id ?? null;
}

function isMetalWatch(product: BotProduct | null) {
  return !product || product.category.toUpperCase() === "WATCHES";
}

export function movementOf(product: BotProduct | null) {
  const description = product?.description.toLowerCase() ?? "";
  if (/автомат|automatic/.test(description)) return "automatic" as const;
  if (/кварц|quartz/.test(description)) return "quartz" as const;
  return null;
}

export function qualityReply(product: BotProduct | null) {
  const name = product ? `«${product.name}» ` : "";
  const steel = isMetalWatch(product) ? "904L ган: хөлс, чийгэнд тэсвэртэй, өнгөлгөө сайтай, арчилгаа хэрэгтэй. " : "";
  const glass = "Сапфир шил өдрийн зураасанд тэсвэртэй, эрдэс шилнээс хатуу. Хүчтэй цохилтод хагарч болно.";
  const ask = product ? "" : `\n${GENTLE_ASK}`;
  return `${name}${steel}${glass}${ask}`.trim();
}

export function movementReply(product: BotProduct | null) {
  const kind = movementOf(product);
  if (product && kind === "automatic") {
    return `«${product.name}» автомат. Бугуйн хөдөлгөөнөөр цэнэглэгддэг, батарейгүй. Зүүхгүй удаан байвал зогсож болно.`;
  }
  if (product && kind === "quartz") {
    return `«${product.name}» кварц. Батарейгаар ажилладаг, ихэвчлэн нарийвчлалтай. Батарейг солино.`;
  }
  const both = "Автомат цаг бугуйн хөдөлгөөнөөр цэнэглэгддэг, батарейгүй. Кварц цаг батарейгаар ажилладаг, ихэвчлэн нарийвчлалтай.";
  if (product) return `${both} «${product.name}»-ийн механизм каталогт алга тул алийг нь гэж хэлэхгүй.`;
  return `${both}\n${GENTLE_ASK}`;
}

export function waterReply(product: BotProduct | null) {
  const meters = product?.description.match(/(\d+)\s*м/i);
  if (product && meters) {
    return { handoff: false, reply: `«${product.name}» ${meters[1]}м усны хамгаалалттай.` };
  }
  return {
    handoff: true,
    reply: `Усны хамгаалалт загвар бүрт өөр. ${product ? `«${product.name}»-ийн тоо каталогт алга. ` : ""}Эзэн шалгаад хэлнэ.`,
  };
}

// Kept so older imports still see which topics have a fixed approved sentence.
export const FAQ = [
  { id: "delivery" as const, answer: DELIVERY_ANSWER },
  { id: "quality" as const, answer: PRODUCT_FACTS.steel },
  { id: "warranty" as const, answer: null },
  { id: "authenticity" as const, answer: null },
  { id: "payment" as const, answer: "QPay on the website, bank transfer for chat orders." },
];
