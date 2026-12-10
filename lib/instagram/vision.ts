import { AI_TIMEOUT_MS } from "@/lib/instagram/ai";
import { IN_STOCK_WATCHES } from "@/lib/instagram/store-facts";

export const WATCH_VISION_MIN_CONFIDENCE = 0.7;

export type WatchVisionMatch = {
  modelId: string | null;
  confidence: number;
  otherWatch: boolean;
  otherName: string | null;
};

type VisionSettings = {
  provider: string;
  model: string;
  apiKey: string;
  baseUrl: string;
};

export function modelAcceptsImages(model: string) {
  const name = model.trim().toLowerCase();
  if (!name) return false;
  if (name.includes("vision")) return true;
  return /^(gpt-4o|gpt-4\.1|gpt-5)/.test(name);
}

export function watchVisionInstructions() {
  const lines = IN_STOCK_WATCHES.map((watch) => `- ${watch.id}: ${watch.name}. ${watch.visual}`);
  return [
    "You identify one watch in a customer photo for the VAULT13 shop.",
    "The customer writes Mongolian. Reply with JSON only, no prose.",
    "JSON shape: {\"modelId\": string|null, \"confidence\": number, \"otherWatch\": boolean, \"otherName\": string|null}.",
    "confidence is from 0 to 1. Set modelId only when the photo clearly matches that visual description.",
    "Never guess. If you are unsure, set modelId to null, otherWatch to false, and confidence below 0.4.",
    "If the photo is clearly a watch but it is not in the list, set modelId to null, otherWatch to true, confidence at least 0.7, and otherName to a short model name with no price and no digits.",
    "In-stock models:",
    ...lines,
  ].join("\n");
}

function chatProvider() {
  return (process.env.AI_PROVIDER ?? "openai").trim().toLowerCase();
}

export function visionSettings(): VisionSettings | null {
  const provider = chatProvider();
  const chatOff = provider === "none" || provider === "off";
  const visionModel = process.env.AI_VISION_MODEL?.trim() ?? "";
  const chatModel = process.env.AI_MODEL?.trim()
    || (provider === "grok" || provider === "xai" ? "grok-3-mini" : "gpt-4o-mini");
  const model = visionModel || (!chatOff && modelAcceptsImages(chatModel) ? chatModel : "");
  const apiKey = process.env.AI_VISION_API_KEY?.trim()
    || (!chatOff ? process.env.AI_API_KEY?.trim() ?? "" : "");
  if (!model || !apiKey) return null;
  const defaultBase = provider === "grok" || provider === "xai"
    ? "https://api.x.ai/v1"
    : "https://api.openai.com/v1";
  const baseUrl = (process.env.AI_VISION_BASE_URL?.trim()
    || process.env.AI_BASE_URL?.trim()
    || defaultBase).replace(/\/$/, "");
  return { provider, model, apiKey, baseUrl };
}

function clampConfidence(value: unknown) {
  const number = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim()
      ? Number(value)
      : Number.NaN;
  if (!Number.isFinite(number)) return 0;
  const unit = number > 1 && number <= 100 ? number / 100 : number;
  return Math.min(1, Math.max(0, unit));
}

function resolveModelId(value: unknown) {
  if (typeof value !== "string") return null;
  const text = value.trim().toLowerCase();
  if (!text || text === "null" || text === "none") return null;
  const found = IN_STOCK_WATCHES.find((watch) =>
    watch.id === text || watch.name.toLowerCase() === text
  );
  return found?.id ?? null;
}

function readText(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return null;
  const text = value.flatMap((part) => {
    if (typeof part === "string") return [part];
    if (part && typeof part === "object" && "text" in part && typeof part.text === "string") return [part.text];
    return [];
  }).join("");
  return text || null;
}

export function parseWatchVision(content: string | null): WatchVisionMatch | null {
  const text = (content ?? "").trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;
  const otherName = typeof record.otherName === "string" ? record.otherName.trim().slice(0, 80) : "";
  return {
    modelId: resolveModelId(record.modelId),
    confidence: clampConfidence(record.confidence),
    otherWatch: record.otherWatch === true,
    otherName: otherName || null,
  };
}

function redact(value: string, secret: string) {
  return value
    .split(secret)
    .join("[redacted]")
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

async function postVision(settings: VisionSettings, body: Record<string, unknown>) {
  const response = await fetch(`${settings.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${settings.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(AI_TIMEOUT_MS),
  });
  return response;
}

export function createWatchVision() {
  const settings = visionSettings();
  if (!settings) return null;

  return {
    async identify(imageUrl: string): Promise<WatchVisionMatch | null> {
      if (!/^https:\/\/\S+$/i.test(imageUrl)) return null;
      const messages = [
        { role: "system", content: watchVisionInstructions() },
        {
          role: "user",
          content: [
            { type: "text", text: "Which in-stock watch is this, if any?" },
            { type: "image_url", image_url: { url: imageUrl } },
          ],
        },
      ];
      const baseBody = { model: settings.model, temperature: 0, messages };
      try {
        let response = await postVision(settings, { ...baseBody, response_format: { type: "json_object" } });
        if (response.status === 400) {
          response = await postVision(settings, baseBody);
        }
        if (!response.ok) {
          const detail = redact(await response.text().catch(() => ""), settings.apiKey);
          console.warn(`[instagram] vision request failed: ${response.status} ${detail}`);
          return null;
        }
        const payload = await response.json() as { choices?: { message?: { content?: unknown } }[] };
        const content = readText(payload.choices?.[0]?.message?.content);
        return parseWatchVision(content);
      } catch (error) {
        const reason = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")
          ? "timeout"
          : "request_error";
        console.warn("[instagram] vision failed", { provider: settings.provider, model: settings.model, reason });
        return null;
      }
    },
  };
}
