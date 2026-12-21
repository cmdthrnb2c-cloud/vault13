import { describe, expect, it } from "vitest";
import type { BotProduct } from "@/lib/instagram/catalog";
import { buildPublicCommentReply, privateCommentBody } from "@/lib/instagram/comments";
import { formatMnt } from "@/lib/instagram/money";
import { planTurn } from "@/lib/instagram/plan";

const unrelated = /сахиус|бөгж|бугуйвч|born to die|leather jacket/i;

function product(partial: Pick<BotProduct, "id" | "name" | "category" | "price"> & Partial<BotProduct>): BotProduct {
  return {
    image: "https://cdn.example.com/item.jpg",
    images: ["https://cdn.example.com/item.jpg"],
    description: "",
    stock: 3,
    availability: "IN_STOCK",
    listingStatus: "available",
    variants: [],
    ...partial,
  };
}

const decoys: BotProduct[] = [
  product({
    id: 90,
    name: "EX сахиус",
    category: "ACCESSORIES",
    price: 45000,
    description: "Мөнгөн сахиус",
    image: "https://cdn.example.com/charm.jpg",
    images: ["https://cdn.example.com/charm.jpg"],
  }),
  product({
    id: 91,
    name: "GA бөгж",
    category: "ACCESSORIES",
    price: 55000,
    description: "Алтан бөгж",
    image: "https://cdn.example.com/ring.jpg",
    images: ["https://cdn.example.com/ring.jpg"],
  }),
  product({
    id: 92,
    name: "TO бугуйвч",
    category: "ACCESSORIES",
    price: 65000,
    description: "Ган бугуйвч",
    image: "https://cdn.example.com/bracelet.jpg",
    images: ["https://cdn.example.com/bracelet.jpg"],
  }),
  product({
    id: 93,
    name: "AT сахиус",
    category: "ACCESSORIES",
    price: 35000,
    description: "Жижиг сахиус",
  }),
  product({
    id: 40,
    name: "Born to Die Lana Del Rey",
    category: "MUSIC_VINYL",
    price: 136000,
    description: "Улаан пянз",
  }),
  product({
    id: 54,
    name: "MEN'S GENUINE LEATHER JACKET",
    category: "CLOTHING",
    price: 499000,
    description: "Арьсан хүрэм",
  }),
];

const rolex = product({
  id: 3,
  name: "ROLEX SUBMARINER",
  category: "WATCHES",
  price: 250000,
  stock: 4,
  description: "Хар циферблат, автомат механизм.",
  image: "https://cdn.example.com/submariner.jpg",
  images: ["https://cdn.example.com/submariner.jpg"],
});

const omega = product({
  id: 10,
  name: "OMEGA SEAMASTER",
  category: "WATCHES",
  price: 350000,
  stock: 5,
  description: "300м усны хамгаалалттай дайвер цаг.",
  image: "https://cdn.example.com/seamaster.jpg",
  images: ["https://cdn.example.com/seamaster.jpg"],
});

function expectWatch(reply: string, name: string, price: number) {
  expect(reply).toMatch(/[А-Яа-яӨөҮү]/);
  expect(reply).toContain(name);
  expect(reply).toContain(formatMnt(price));
  expect(reply).toContain("бэлэн");
  expect(reply).not.toMatch(unrelated);
}

function expectFallbackWatch(reply: string, name: string, price: number) {
  expect(reply).toMatch(/[А-Яа-яӨөҮү]/);
  expect(reply).toContain(name);
  expect(reply).toContain(formatMnt(price));
  expect(reply).toContain("бэлэн");
  expect(reply).not.toContain("каталогоос олдсонгүй");
  expect(reply).not.toMatch(unrelated);
}

describe("watch questions stay on the asked watch", () => {
  it("uses the approved fallback when a known watch is missing from the catalog", () => {
    const rolexReply = planTurn({ text: "Rolex байгаа юу?", draft: {}, catalog: decoys });
    expectFallbackWatch(rolexReply.reply, "Rolex", 250000);
    expect(rolexReply.handoff).toBeNull();

    const omegaReply = planTurn({ text: "Omega хэд вэ?", draft: {}, catalog: decoys });
    expectFallbackWatch(omegaReply.reply, "Omega Seamaster Diver 300M", 350000);
    expect(omegaReply.handoff).toBeNull();

    const tomi = planTurn({ text: "TOMI хэд вэ?", draft: {}, catalog: decoys });
    expectFallbackWatch(tomi.reply, "TOMI", 128000);
    expect(tomi.handoff).toBeNull();

    const cyrillic = planTurn({ text: "ролекс байгаа юу?", draft: {}, catalog: decoys });
    expectFallbackWatch(cyrillic.reply, "Rolex", 250000);

    const casio = planTurn({ text: "Casio price", draft: {}, catalog: decoys });
    expectFallbackWatch(casio.reply, "Casio", 149000);
    expect(casio.reply).not.toContain(formatMnt(109000));
    expect(casio.reply).not.toContain("Хямдралын өмнөх үнэ");
  });

  it("uses the catalog row for that watch, including its description and photo", () => {
    const catalog = [...decoys, rolex, omega];
    const asked = planTurn({ text: "Rolex байгаа юу?", draft: {}, catalog });
    expectWatch(asked.reply, "ROLEX SUBMARINER", 250000);
    expect(asked.reply).toContain("4");
    expect(asked.reply).toContain("Хар циферблат");
    expect(asked.images).toEqual(["https://cdn.example.com/submariner.jpg"]);
    expect(asked.handoff).toBeNull();

    const price = planTurn({ text: "Omega хэд вэ?", draft: {}, catalog });
    expectWatch(price.reply, "OMEGA SEAMASTER", 350000);
    expect(price.reply).toContain("дайвер");
    expect(price.images).toEqual(["https://cdn.example.com/seamaster.jpg"]);
    expect(price.reply).not.toContain(formatMnt(45000));

    const pictures = planTurn({ text: "Send me pictures of the Rolex", draft: {}, catalog });
    expect(pictures.images).toEqual(["https://cdn.example.com/submariner.jpg"]);
    expect(pictures.reply).not.toMatch(unrelated);

    const cyrillic = planTurn({ text: "ролекс байгаа юу?", draft: {}, catalog });
    expect(cyrillic.reply).toContain("ROLEX SUBMARINER");
    expect(cyrillic.reply).toContain("Хар циферблат");
    expect(cyrillic.reply).not.toMatch(unrelated);
  });

  it("lists only that brand when several models match", () => {
    const pepsi = product({
      id: 2,
      name: "ROLEX GMT-MASTER II PEPSI",
      category: "WATCHES",
      price: 250000,
      stock: 4,
      description: "Улаан, цэнхэр хүрээ.",
    });
    const asked = planTurn({ text: "Rolex байгаа юу?", draft: {}, catalog: [...decoys, rolex, pepsi] });
    expect(asked.reply).toContain("Rolex:");
    expect(asked.reply).toContain("ROLEX SUBMARINER");
    expect(asked.reply).toContain("GMT-MASTER");
    expect(asked.reply).toContain(formatMnt(250000));
    expect(asked.reply).toContain("Нэрийг нь хэлбэл дэлгэрүүлнэ.");
    expect(asked.reply).not.toContain("Улаан, цэнхэр хүрээ");
    expect(asked.reply).not.toMatch(unrelated);
    expect(asked.reply.length).toBeLessThan(400);
    expect(asked.handoff).toBeNull();
    expect(asked.images).toEqual([]);
  });

  it("keeps a six-model Rolex reply to short lines", () => {
    const long = "Автомат механизм: Зайгаар биш, бугуйн хөдөлгөөнөөр цэнэглэгддэг. Хар циферблат: Цэвэрхэн, спортлог харагдана. Бугуйвч: Oyster ган бугуйвч.";
    const names = [
      "ROLEX GMT-MASTER II PEPSI",
      "ROLEX SUBMARINER",
      "ROLEX DATEJUST",
      "ROLEX YACHT-MASTER ROSE GOLD",
      "Rolex Datejust Blue Dial",
      "ROLEX SOLD OUT MODEL",
    ];
    const models = names.map((name, index) => product({
      id: index + 1,
      name,
      category: "WATCHES",
      price: 250000,
      stock: index === 5 ? 0 : 3,
      description: long,
    }));
    const asked = planTurn({ text: "Rolex", draft: {}, catalog: [...decoys, ...models] });
    const modelLines = asked.reply.split("\n").filter((line) => line.startsWith("- "));
    expect(modelLines).toHaveLength(5);
    expect(modelLines.every((line) => /— .+₮ \((бэлэн|дууссан)\)$/.test(line))).toBe(true);
    expect(asked.reply).toContain("Бас 1 загвар байна.");
    expect(asked.reply).toContain("Нэрийг нь хэлбэл дэлгэрүүлнэ.");
    expect(asked.reply).not.toContain("ROLEX SOLD OUT MODEL");
    expect(asked.reply).not.toContain("Автомат механизм");
    expect(asked.reply).not.toContain("бугуйн х");
    expect(asked.reply.length).toBeLessThan(400);
    expect(asked.images).toEqual([]);

    const pub = buildPublicCommentReply(asked.reply, true);
    expect(pub).toContain("Дэлгэрэнгүйг DM-ээр илгээлээ");
    expect(pub.length).toBeLessThan(120);
    expect(pub).not.toContain("Автомат механизм");
  });

  it("keeps a single watch answer to a short detail", () => {
    const detailed = product({
      id: 3,
      name: "ROLEX SUBMARINER",
      category: "WATCHES",
      price: 250000,
      stock: 4,
      description: "Автомат механизм: Зайгаар биш, бугуйн хөдөлгөөнөөр цэнэглэгддэг. Хар циферблат: Цэвэрхэн, спортлог харагдана. Бугуйвч: Oyster ган бугуйвч маш урт үргэлжлэл.",
    });
    const asked = planTurn({ text: "Rolex байгаа юу?", draft: {}, catalog: [detailed] });
    expect(asked.reply).toContain("ROLEX SUBMARINER");
    expect(asked.reply).toContain(formatMnt(250000));
    expect(asked.reply).toContain("бэлэн");
    expect(asked.reply).toContain("Автомат механизм: Зайгаар биш, бугуйн хөдөлгөөнөөр цэнэглэгддэг.");
    expect(asked.reply).toContain("Хар циферблат: Цэвэрхэн, спортлог харагдана.");
    expect(asked.reply).not.toContain("Oyster");
    expect(asked.reply).not.toMatch(/бугуйн х$/m);
    expect(asked.reply.length).toBeLessThan(400);
    const detail = asked.reply.split("\n").slice(2).join(" ");
    expect(detail.length).toBeLessThanOrEqual(150);
  });

  it("uses the Tissot fallback when no Supabase row exists, and the row when it does", () => {
    const asked = planTurn({ text: "Tissot байгаа юу?", draft: {}, catalog: decoys });
    expectFallbackWatch(asked.reply, "Tissot PRX Powermatic 80", 300000);
    expect(asked.handoff).toBeNull();

    const soldOut = product({
      id: 4,
      name: "TISSOT PRX",
      category: "WATCHES",
      price: 300000,
      stock: 0,
      description: "PRX Powermatic",
    });
    const fromRow = planTurn({ text: "Tissot хэд вэ?", draft: {}, catalog: [...decoys, soldOut] });
    expect(fromRow.reply).toContain("TISSOT PRX");
    expect(fromRow.reply).toContain("одоогоор үлдэгдэлгүй байна");
    expect(fromRow.reply).toContain(formatMnt(300000));
    expect(fromRow.reply).not.toMatch(unrelated);
    expect(fromRow.handoff?.reason).toBe("out_of_stock");
  });

  it("does not hand off an unknown brand or suggest an unverified order", () => {
    const asked = planTurn({ text: "Do you have a Patek?", draft: {}, catalog: decoys });
    expect(asked.reply).toContain("каталогоос олдсонгүй");
    expect(asked.reply).not.toMatch(/\d|₮|эзэн тантай холбогдоно/i);
    expect(asked.reply).not.toMatch(unrelated);
    expect(asked.handoff).toBeNull();
  });

  it("can show the fallback price on a public comment when the catalog row is missing", () => {
    const full = planTurn({ text: "Omega хэд вэ?", draft: {}, catalog: decoys });
    expectFallbackWatch(full.reply, "Omega Seamaster Diver 300M", 350000);
    const pub = buildPublicCommentReply(full.reply, true);
    expect(pub).toContain("₮");
    expect(pub).toContain("Дэлгэрэнгүйг DM-ээр илгээлээ");
    expect(pub).not.toMatch(unrelated);
    expect(privateCommentBody("555", full.reply).message.text).toBe(full.reply);

    const hidden = buildPublicCommentReply(full.reply, false);
    expect(hidden).not.toContain("₮");
    expect(hidden).toContain("Omega");
    expect(hidden).not.toMatch(unrelated);
  });
});
