import type { BotProduct } from "./catalog";
import { formatMnt } from "./money";
import { IN_STOCK_WATCHES, matchStoreFact } from "./store-facts";

// Keep punctuation until we have separated a range from a single ceiling.
export function watchBudget(text: string) {
  const value = text.toLowerCase().replace(/мянгаас/g, "мянга аас").replace(/(\d)[, .](?=\d{3}(?!\d))/g, "$1");
  if (!/(?:tsag|цаг|watch|төсөв|tosov|budget|tohiroh|тохирох|багтах|bagtah)/.test(value)) return null;
  if (/утас|phone|оосор|бугуйвч|хүргэлт|хямдруул|hymdruul|mm|мм/.test(value)) return null;
  const range = value.match(/(?<!\d)(\d{1,7})\s*(к|k|мянга)?\s*(?:[-–—~]\s*(?:аас|ээс|aas)?|аас|ээс|aas|to\s)\s*(\d{1,7})\s*(к|k|мянга|₮|төг)?(?!\d)/);
  if (range) {
    const max = Number(range[3]) * (/^(к|k|мянга)$/.test(range[4] ?? "") ? 1000 : 1);
    const min = Number(range[1]) * (range[2] || (Number(range[1]) < 1000 && max >= 10000) ? 1000 : 1);
    if (min >= 10000 && min <= max && max <= 9999999) return { min, max };
    return null;
  }
  if ((value.match(/\d+/g) ?? []).length !== 1) return null;
  const amount = value.match(/(?<!\d)(\d{1,7})\s*(к|k|мянга|₮|төг)?(?!\d)/);
  if (!amount || !/төсөв|tosov|budget|багта|bagta|хүртэл|дотор|dotor|hurtel|доош|doosh|up to|хэтрэхгүй/.test(value)) return null;
  const max = Number(amount[1]) * (/^(к|k|мянга)$/.test(amount[2] ?? "") ? 1000 : 1);
  return max >= 10000 && max <= 9999999 ? { min: 0, max } : null;
}

export function spokenBudgetAmount(text: string) {
  const value = text.toLowerCase().replace(/(\d)[, .](?=\d{3}(?!\d))/g, "$1");
  if (/наст|насны|настай|nastai|nasnii|years? old/.test(value)) return null;
  if (/утас|phone|хаяг|hayag/.test(value)) return null;
  const amount = value.match(/(?<!\d)(\d{1,7})\s*(к|k|мянга|₮|төг)?(?!\d)/);
  if (!amount) return null;
  const max = Number(amount[1]) * (/^(к|k|мянга)$/.test(amount[2] ?? "") || (Number(amount[1]) < 1000 && !amount[2]) ? 1000 : 1);
  return max >= 10000 && max <= 9999999 ? max : null;
}

export function budgetReply(text: string, catalog: BotProduct[]) {
  const budget = watchBudget(text);
  if (!budget) return null;
  const watches = catalog.filter(p => p.category === "WATCHES");
  const live = watches.filter(p => p.stock > 0 && p.availability === "IN_STOCK" && p.listingStatus === "available"
    && !p.variants.some(v => v.price && v.price !== p.price));
  // A live listing, even when sold out, takes precedence over the static list.
  const fallback = IN_STOCK_WATCHES.filter(w => !watches.some(p =>
    p.name.toLowerCase() === w.name.toLowerCase() ||
    (matchStoreFact(w.name) && matchStoreFact(p.name)?.id === matchStoreFact(w.name)?.id)));
  const brand = matchStoreFact(text);
  const options = [...live, ...fallback].filter(p =>
    p.price >= budget.min && p.price <= budget.max && (!brand || matchStoreFact(p.name)?.id === brand.id)
  ).sort((a, b) => a.price - b.price).slice(0, 2);
  const label = budget.min ? `${formatMnt(budget.min)}–${formatMnt(budget.max)}-ийн` : `${formatMnt(budget.max)} хүртэлх`;
  if (!options.length) return `${label} төсөвт багтах ${brand ? brand.name + " " : ""}цаг одоогийн жагсаалтад алга байна. Төсвөөс тань арай өндөр үнэтэй загвар санал болгох уу?`;
  return `${label} төсөвт ${options.map(p => p.name + " (" + formatMnt(p.price) + ")").join(", ")} багтана.`;
}
