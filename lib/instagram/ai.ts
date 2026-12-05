import { searchCatalog, type BotProduct } from "@/lib/instagram/catalog";
import { parseModelSlots, type Slots } from "@/lib/instagram/intent";
import type { Draft } from "@/lib/instagram/types";

type ChatMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: {
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }[];
  tool_call_id?: string;
};

const EXTRACT_TOOL = {
  type: "function",
  function: {
    name: "search_catalog",
    description: "Look up real VAULT13 products. Prices, stock, colors, sizes, and image URLs in the result are the only facts that exist.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Product name words. Empty if unknown." },
        category: {
          type: "string",
          enum: ["WATCHES", "CLOTHING", "FOOTWEAR", "JACKETS", "ACCESSORIES", ""],
        },
        color: { type: "string" },
      },
    },
  },
};

const EXTRACT_SYSTEM = [
  "You extract shopping intent for VAULT13, a shop in Mongolia.",
  "Call search_catalog before choosing a product.",
  "Then return JSON only with keys intent, productQuery, category, color, size, quantity.",
  "intent is one of greet, price, availability, colors, sizes, pictures, buy, confirm, decline, handoff, unknown.",
  "category is WATCHES, CLOTHING, FOOTWEAR, JACKETS, ACCESSORIES, or null.",
  "Do not include a price or a stock number. The server reads those from the database.",
  "Customers may write in English or Mongolian.",
].join(" ");

const POLISH_SYSTEM = [
  "Rewrite the shop reply in friendly, casual, polite Mongolian.",
  "Keep it clear and not stiff.",
  "Do not add products, prices, stock counts, colors, sizes, phone numbers, or links that are not already in the reply.",
  "Keep every number exactly. If you are unsure, return the original reply unchanged.",
].join(" ");

function aiConfig() {
  const provider = (process.env.AI_PROVIDER ?? "openai").trim().toLowerCase();
  const apiKey = process.env.AI_API_KEY?.trim() ?? "";
  if (!apiKey || provider === "none" || provider === "off") return null;
  const baseUrl = (process.env.AI_BASE_URL?.trim() || "https://api.openai.com/v1").replace(/\/$/, "");
  const model = process.env.AI_MODEL?.trim() || "gpt-4o-mini";
  return { provider, apiKey, baseUrl, model };
}

async function complete(messages: ChatMessage[], tools?: unknown[]) {
  const config = aiConfig();
  if (!config) return null;

  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: config.model,
      temperature: 0,
      messages,
      ...(tools ? { tools } : {}),
    }),
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    throw new Error(`AI request failed (${response.status}).`);
  }

  const payload = await response.json() as {
    choices?: { message?: ChatMessage }[];
  };
  return payload.choices?.[0]?.message ?? null;
}

function parseJsonContent(content: string | null) {
  if (!content) return null;
  const start = content.indexOf("{");
  const end = content.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(content.slice(start, end + 1)) as unknown;
  } catch {
    return null;
  }
}

export function createShopAi(catalogForTools?: BotProduct[]) {
  if (!aiConfig()) return null;

  return {
    async extractSlots(text: string, draft: Draft, catalog: BotProduct[]): Promise<Partial<Slots> | null> {
      const products = catalogForTools ?? catalog;
      const messages: ChatMessage[] = [
        { role: "system", content: EXTRACT_SYSTEM },
        {
          role: "user",
          content: JSON.stringify({
            message: text,
            awaiting: draft.awaiting ?? null,
          }),
        },
      ];

      for (let step = 0; step < 3; step += 1) {
        const message = await complete(messages, [EXTRACT_TOOL]);
        if (!message) return null;
        const calls = message.tool_calls ?? [];
        if (calls.length === 0) {
          return parseModelSlots(parseJsonContent(message.content));
        }

        messages.push({
          role: "assistant",
          content: message.content,
          tool_calls: calls,
        });
        for (const call of calls) {
          let args: { query?: string; category?: string; color?: string } = {};
          try {
            args = JSON.parse(call.function.arguments) as typeof args;
          } catch {
            args = {};
          }
          const result = call.function.name === "search_catalog"
            ? searchCatalog(products, args)
            : [];
          messages.push({
            role: "tool",
            tool_call_id: call.id,
            content: JSON.stringify(result),
          });
        }
      }
      return null;
    },

    async polish(reply: string) {
      const message = await complete([
        { role: "system", content: POLISH_SYSTEM },
        { role: "user", content: reply },
      ]);
      const text = message?.content?.trim() ?? "";
      return text || null;
    },
  };
}
