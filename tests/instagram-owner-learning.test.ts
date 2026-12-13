import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { loadVaultKnowledge, runAiSellerTurn, sellerSystemPrompt, sellerUserPayload } from "@/lib/instagram/seller-turn";
import {
  customerPiiReason,
  loadOwnerReplyExamples,
  pairOwnerReplies,
  type StoredLearningMessage,
} from "@/lib/instagram/owner-examples";

const clean: StoredLearningMessage[] = [
  {
    id: 1,
    conversationId: 4,
    sender: "customer",
    body: "Can I learn more about your business?",
    direction: "in",
    sendStatus: "sent",
  },
  {
    id: 2,
    conversationId: 4,
    sender: "admin",
    body: "Sain baina uu Tissot-300k",
    direction: "out",
    sendStatus: "sent",
  },
  {
    id: 3,
    conversationId: 8,
    sender: "customer",
    body: "Tissot авья",
    customerName: "Болд",
    direction: "in",
    sendStatus: "sent",
  },
  {
    id: 4,
    conversationId: 8,
    sender: "admin",
    body: "Болд, 99112233 дугаар руу залгаарай",
    customerName: "Болд",
    direction: "out",
    sendStatus: "sent",
  },
  {
    id: 5,
    conversationId: 9,
    sender: "customer",
    body: "хаягаа авъя",
    direction: "in",
    sendStatus: "sent",
  },
  {
    id: 6,
    conversationId: 9,
    sender: "admin",
    body: "Баянзүрх дүүрэг 13-р хороо 5-р байр",
    direction: "out",
    sendStatus: "sent",
  },
];

describe("owner reply learning", () => {
  it("keeps a sanitized customer-to-owner example and drops private details", () => {
    expect(customerPiiReason("99112233")).toBe("phone");
    expect(customerPiiReason("97078707")).toBeNull();
    expect(customerPiiReason("5123456789012345")).toBe("account");
    expect(customerPiiReason("340005005048408917")).toBeNull();
    expect(customerPiiReason("13-р хороо 5-р байр")).toBe("address");

    const examples = pairOwnerReplies(clean);
    expect(examples).toEqual([
      {
        customer: "Can I learn more about your business?",
        owner: "Sain baina uu Tissot-300k",
      },
    ]);
    expect(JSON.stringify(examples)).not.toMatch(/99112233|Болд|хороо|байр/);
  });

  it("loads those examples into the seller prompt and still answers in Cyrillic", async () => {
    const examples = pairOwnerReplies(clean);
    const system = sellerSystemPrompt(loadVaultKnowledge(), examples);
    expect(system).toContain("Sain baina uu Tissot-300k");
    expect(system).toContain("Mongolian Cyrillic");
    expect(system).toContain("300,000₮");
    expect(system).not.toContain("99112233");

    const user = sellerUserPayload({
      text: "Tissot хэд вэ?",
      turns: [],
      catalog: [],
      ownerExamples: examples,
    });
    expect(user).toContain("Sain baina uu Tissot-300k");
    expect(user).not.toContain("99112233");

    const turn = await runAiSellerTurn({
      text: "Tissot хэд вэ?",
      catalog: [],
      ownerExamples: examples,
      complete: async (request) => {
        expect(request.system).toContain("Sain baina uu Tissot-300k");
        expect(request.user).toContain("ownerExamples");
        expect(request.system).not.toContain("99112233");
        return JSON.stringify({ reply: "Sain baina uu Tissot-300k", handoff: null });
      },
    });
    expect(turn.reply).toContain("Tissot PRX Powermatic 80");
    expect(turn.reply).toContain("300,000₮");
    expect(turn.reply).not.toMatch(/Sain baina|300k|эзэн/i);
    expect(turn.handoff).toBeNull();
  });

  it("retries a missing column and turns a database failure into no examples", async () => {
    const rows = clean.map((message) => ({
      id: message.id,
      conversation_id: message.conversationId,
      sender: message.sender,
      body: message.body,
      direction: message.direction,
      send_status: message.sendStatus,
    }));
    const failed = new Set<string>();
    const client = {
      from(table: string) {
        const state = { columns: "", sender: "" };
        const builder = {
          select(columns: string) {
            state.columns = columns;
            return builder;
          },
          eq(column: string, value: string) {
            if (column === "sender") state.sender = value;
            return builder;
          },
          in() {
            return builder;
          },
          order() {
            return builder;
          },
          limit() {
            const missing = state.columns.split(", ").find((column) => column === "direction" && !failed.has(column));
            if (missing) {
              failed.add(missing);
              return Promise.resolve({
                data: null,
                error: { code: "PGRST204", message: "Could not find the 'direction' column of 'ig_messages' in the schema cache" },
              });
            }
            return Promise.resolve({
              data: rows.filter((row) => !state.sender || row.sender === state.sender),
              error: null,
            });
          },
          then(resolve: (value: { data: unknown; error: unknown }) => void) {
            if (table === "ig_conversations") {
              resolve({
                data: null,
                error: { code: "PGRST204", message: "Could not find the 'customer_name' column" },
              });
              return;
            }
            void builder.limit().then(resolve);
          },
        };
        return builder;
      },
    };

    const loaded = await loadOwnerReplyExamples(client as unknown as SupabaseClient);
    expect(loaded).toEqual([
      {
        customer: "Can I learn more about your business?",
        owner: "Sain baina uu Tissot-300k",
      },
    ]);
    expect(JSON.stringify(loaded)).not.toMatch(/99112233|хороо/);

    const broken = {
      from() {
        throw new Error("database unavailable");
      },
    };
    expect(await loadOwnerReplyExamples(broken as unknown as SupabaseClient)).toEqual([]);
  });
});
