import { isPurchasable, type BotProduct } from "./catalog";

// Optional, server-side only. Both the purchased item and bonus must be
// available in the current catalog. Do not reserve stock or promise a gift.
export function activeGift(catalog: BotProduct[], productId: number | undefined, now: number) {
  const raw = process.env.INSTAGRAM_GIFT_OFFER?.trim();
  if (!raw || !productId) return null;
  try {
    const { productIds, giftId, start, end } = JSON.parse(raw);
    if (!Array.isArray(productIds) || !productIds.includes(productId) || giftId === productId) return null;
    if (![start, end].every(value => typeof value === "string" && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(value))) return null;
    if (!(Date.parse(start) <= now && now < Date.parse(end))) return null;
    const ready = (p: BotProduct) => p.availability === "IN_STOCK" && isPurchasable(p)
      && (p.variants.length === 0 || p.variants.some(v => v.availability === "IN_STOCK" && v.sizes.some(s => s.stock > 0)));
    const gift = catalog.find(p => p.id === giftId && ready(p));
    if (!gift || !catalog.some(p => p.id === productId && ready(p))) return null;
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Ulaanbaatar", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(Date.parse(end));
    const value = (key: string) => parts.find(part => part.type === key)?.value;
    return { id: giftId + "/" + Date.parse(end),
      text: value("month") + "-р сарын " + value("day") + "-ны " + value("hour") + ":" + value("minute") +
        " хүртэл " + gift.name + " бэлэгтэй." };
  } catch {
    return null;
  }
}
