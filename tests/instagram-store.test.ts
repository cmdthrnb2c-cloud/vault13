import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { BURST_WINDOW_MS, DUPLICATE_REPLY_WINDOW_MS } from "@/lib/instagram/burst";
import {
  customerImageFollowed,
  customerImagePreceded,
  discardPendingBotReply,
  earlierBotReply,
  hasCustomerMessageSinceLastBotReply,
  loadCatalog,
  recentConversationTurns,
} from "@/lib/instagram/store";

function clientWithProducts(data: unknown, error: Error | null = null) {
  const order = vi.fn().mockResolvedValue({ data, error });
  const select = vi.fn().mockReturnValue({ order });
  const from = vi.fn().mockReturnValue({ select });
  return {
    client: { from } as unknown as SupabaseClient,
    from,
    select,
    order,
  };
}

describe("Instagram catalog loading", () => {
  it("uses Supabase product price, inventory, description, and variants", async () => {
    const query = clientWithProducts([{
      id: 21,
      name: "Omega Seamaster Diver 300",
      category: "WATCHES",
      price: "350000",
      image: "https://cdn.example.com/omega.jpg",
      images: ["https://cdn.example.com/omega.jpg"],
      description: "Автомат механизмтэй",
      stock: 2,
      availability: "IN_STOCK",
      variants: [],
    }]);

    const catalog = await loadCatalog(query.client);

    expect(query.from).toHaveBeenCalledWith("products");
    expect(query.select).toHaveBeenCalledWith("*");
    expect(query.order).toHaveBeenCalledWith("id", { ascending: true });
    expect(catalog).toMatchObject([{
      name: "Omega Seamaster Diver 300",
      price: 350000,
      stock: 2,
      description: "Автомат механизмтэй",
    }]);
  });

  it("surfaces Supabase errors instead of returning an empty catalog", async () => {
    const error = new Error("product query failed");
    const query = clientWithProducts(null, error);

    await expect(loadCatalog(query.client)).rejects.toBe(error);
  });
});

type Row = Record<string, unknown>;

function messageClient(rows: Row[]) {
  return {
    from() {
      const filters: ((row: Row) => boolean)[] = [];
      let sortColumn: string | null = null;
      let sortAscending = true;
      let max: number | null = null;
      const matched = () => {
        let found = rows.filter((row) => filters.every((keep) => keep(row)));
        if (sortColumn) {
          const column = sortColumn;
          found = [...found].sort((left, right) => {
            const a = left[column];
            const b = right[column];
            if (typeof a === "number" && typeof b === "number") return sortAscending ? a - b : b - a;
            if (a === b) return 0;
            const order = String(a) > String(b) ? 1 : -1;
            return sortAscending ? order : -order;
          });
        }
        return max == null ? found : found.slice(0, max);
      };
      const query = {
        select() { return query; },
        eq(column: string, value: unknown) {
          filters.push((row) => row[column] === value);
          return query;
        },
        lt(column: string, value: unknown) {
          filters.push((row) => Number(row[column]) < Number(value));
          return query;
        },
        gt(column: string, value: unknown) {
          filters.push((row) => Number(row[column]) > Number(value));
          return query;
        },
        gte(column: string, value: unknown) {
          filters.push((row) => String(row[column]) >= String(value));
          return query;
        },
        order(column: string, options?: { ascending?: boolean }) {
          sortColumn = column;
          sortAscending = options?.ascending !== false;
          return query;
        },
        limit(count: number) {
          max = count;
          return query;
        },
        delete() { return query; },
        maybeSingle: async () => ({ data: matched()[0] ?? null, error: null }),
        then(
          onFulfilled?: (value: { data: Row[]; error: null }) => unknown,
          onRejected?: (reason: unknown) => unknown,
        ) {
          return Promise.resolve({ data: matched(), error: null }).then(onFulfilled, onRejected);
        },
      };
      return query;
    },
  } as unknown as SupabaseClient;
}

describe("photo burst lookups", () => {
  const now = Date.parse("2026-12-13T05:00:10.000Z");
  const at = (offsetMs: number) => new Date(now + offsetMs).toISOString();
  const photo = {
    id: 1,
    conversation_id: 7,
    meta_message_id: "photo",
    direction: "in",
    sender: "customer",
    created_at: at(-2_000),
    attachments: [{ type: "image", url: "https://cdn.example/pepsi.jpg" }],
    body: "",
  };
  const question = {
    id: 2,
    conversation_id: 7,
    meta_message_id: "ene-bnu",
    direction: "in",
    sender: "customer",
    created_at: at(0),
    attachments: [],
    body: "ene bnu",
  };
  const sent = {
    id: 4,
    conversation_id: 7,
    meta_message_id: "out-1",
    direction: "out",
    sender: "bot",
    send_status: "sent",
    created_at: at(-1_000),
    attachments: [],
    body: "Rolex GMT-Master II Pepsi — 250,000₮.",
  };
  const older = {
    ...sent,
    id: 3,
    meta_message_id: "out-old",
    created_at: at(-60_000),
    body: "Omega Seamaster Diver 300M — 350,000₮.",
  };

  function client() {
    return messageClient([photo, question, older, sent]);
  }

  it("sees a photo that arrived just before ene bnu and ignores an older one", async () => {
    const supabase = client();
    expect(await customerImagePreceded(supabase, 7, "ene-bnu", BURST_WINDOW_MS)).toBe(true);
    expect(await customerImagePreceded(supabase, 7, "ene-bnu", 1_000)).toBe(false);
    expect(await customerImageFollowed(supabase, 7, "ene-bnu")).toBe(false);
  });

  it("sees a photo that arrives after a short question", async () => {
    const laterPhoto = { ...photo, id: 5, meta_message_id: "later-photo", created_at: at(500) };
    const supabase = messageClient([question, laterPhoto]);
    expect(await customerImageFollowed(supabase, 7, "ene-bnu")).toBe(true);
    expect(await customerImagePreceded(supabase, 7, "ene-bnu", BURST_WINDOW_MS)).toBe(false);
  });

  it("returns the latest bot reply inside the duplicate window", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    try {
      const supabase = client();
      expect(await earlierBotReply(supabase, 7, 8, DUPLICATE_REPLY_WINDOW_MS)).toBe(sent.body);
      expect(await earlierBotReply(supabase, 7, 4, DUPLICATE_REPLY_WINDOW_MS)).toBeNull();
      expect(await earlierBotReply(supabase, 7, 8, 500)).toBeNull();
      await expect(discardPendingBotReply(supabase, 9)).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("reply races", () => {
  const customer = { conversation_id: 7, id: 1, direction: "in", sender: "customer", body: "Une", meta_message_id: "a" };
  it.each([["admin", "sent"], ["bot", "stored"], ["bot", "sent"]])("yields to %s (%s)", async (sender, status) => {
    const outgoing = { conversation_id: 7, id: 2, direction: "out", sender, send_status: status, created_at: new Date().toISOString() };
    const db = messageClient([customer, outgoing]);
    expect(await hasCustomerMessageSinceLastBotReply(db, 7, 3)).toBe(false);
    expect(await hasCustomerMessageSinceLastBotReply(messageClient([customer, outgoing, { ...customer, id: 4 }]), 7, 5)).toBe(true);
  });

  it("lets the delivery question answer instead of an older post", async () => {
    const db = messageClient([{ ...customer, body: "", attachments: [{ type: "ig_post" }] },
      { ...customer, id: 2, meta_message_id: "b", body: "Хүргэлт байгаа юу ?" }]);
    expect(await hasCustomerMessageSinceLastBotReply(db, 7, 3, "a")).toBe(false);
    expect(await hasCustomerMessageSinceLastBotReply(db, 7, 4)).toBe(true);
  });
});

it.each(["sent", "failed"])("resets selection history only after an overview was delivered (%s)", async status => {
  const db = messageClient([
    { id: 1, conversation_id: 4, direction: "in", sender: "customer", body: "Rolex Pepsi" },
    { id: 2, conversation_id: 4, direction: "out", sender: "bot", body: "Утас, хаяг?", send_status: "sent" },
    { id: 3, conversation_id: 4, direction: "in", sender: "customer", body: "ymr2 tsag bn" },
    { id: 4, conversation_id: 4, direction: "out", sender: "bot", body: "Бэлэн загварууд", intent: "watch_overview", send_status: status },
    { id: 5, conversation_id: 4, direction: "in", sender: "customer", body: "авъя" },
  ]);
  const { recentTurns } = await recentConversationTurns(db, 4, 5);
  expect(recentTurns.map(turn => turn.text)).toEqual(status === "sent"
    ? ["Бэлэн загварууд"] : ["Rolex Pepsi", "Утас, хаяг?", "ymr2 tsag bn"]);
});

it("only counts earlier delivered turns for language and sales context", async () => {
  const client = messageClient([
    { id: 1, conversation_id: 4, direction: "out", sender: "bot", body: "Гараагүй", send_status: "failed" },
    { id: 2, conversation_id: 4, direction: "out", sender: "bot", body: "Сайн байна уу", send_status: "sent" },
    { id: 3, conversation_id: 4, direction: "in", sender: "customer", body: "How much is this?" },
    { id: 4, conversation_id: 4, direction: "in", sender: "customer", body: "Is it blue?" },
  ]);
  const { recentTurns } = await recentConversationTurns(client, 4, 3);
  expect(recentTurns).toEqual([{ role: "bot", text: "Сайн байна уу", createdAt: null }]);
});

it("keeps contact details and approval digits out of later model history", async () => {
  const rows = [
    { direction: "in", sender: "customer", body: "9911 2233" },
    { direction: "in", sender: "customer", body: "Хаяг БЗД 123-р байр" },
    { direction: "out", sender: "bot", intent: "order_review", body: "БЗД 123-р байр Батлах 5421" },
    { direction: "in", sender: "customer", body: "Батлах 5421" },
  ];
  const db = messageClient(rows.map((row, index) => ({ ...row, id: index + 1, conversation_id: 4, send_status: "sent" })));
  const { recentTurns } = await recentConversationTurns(db, 4, 5);
  expect(recentTurns).toHaveLength(4);
  expect(JSON.stringify(recentTurns)).not.toMatch(/9911|2233|БЗД|5421/);
});
