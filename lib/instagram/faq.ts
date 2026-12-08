import { normalizeText } from "@/lib/instagram/catalog";

export type FaqEntry = {
  id: "delivery" | "quality" | "authenticity" | "warranty" | "payment";
  words: string[];
  // Null means the owner has not approved an answer yet. The bot hands the chat over.
  answer: string | null;
};

// Owner-approved answers live here. Edit the string when the shop's policy changes.
export const FAQ: FaqEntry[] = [
  {
    id: "delivery",
    words: ["хүргэлт", "хүргэлттэй", "хүргэлтийн", "delivery", "shipping"],
    answer: "Хот дотор хүргэлт үнэгүй, захиалсан өдөртөө хүргэгдэнэ. Шуурхай хүргэлт 15,000₮, хаягаасаа хамаарч 30 минутаас 2 цагийн дотор авах боломжтой. Хөдөө орон нутаг руу унаанд тавьж явуулна.",
  },
  {
    id: "quality",
    words: ["чанар", "чанартай", "чанарын", "quality"],
    answer: null,
  },
  {
    id: "authenticity",
    words: ["жинхэнэ", "оригинал", "authentic", "fake"],
    answer: null,
  },
  {
    id: "warranty",
    words: ["баталгаа", "гарант", "warranty", "guarantee"],
    answer: null,
  },
  {
    id: "payment",
    words: ["төлбөр", "данс", "qpay", "payment", "pay"],
    answer: null,
  },
];

export const OWNER_WILL_ANSWER = "Энийг эзэн тодорхой хэлж өгнө, удахгүй холбогдоно.";

export function matchFaq(text: string) {
  const normalized = normalizeText(text);
  if (!normalized) return null;
  return FAQ.find((entry) => entry.words.some((word) => normalized.includes(normalizeText(word)))) ?? null;
}
