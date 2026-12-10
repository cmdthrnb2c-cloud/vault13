import { AI_TIMEOUT_MS } from "@/lib/instagram/ai";
import { IN_STOCK_WATCHES } from "@/lib/instagram/store-facts";
import {
  refsForBrand,
  WATCH_BRANDS,
  watchRefImageUrl,
  type WatchBrand,
} from "@/lib/instagram/watch-refs";

// A boxed or angled photo can still be a clear dial-and-bezel match without a studio score of 0.9.
export const WATCH_VISION_MIN_CONFIDENCE = 0.6;
export const WATCH_VISION_CANDIDATE_MIN = 0.5;

export type WatchVisionMatch = {
  modelId: string | null;
  confidence: number;
  otherWatch: boolean;
  otherName: string | null;
  candidates?: string[];
};

type VisionContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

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
  if (/^grok-4\.7/.test(name)) return true;
  return /^(gpt-4o|gpt-4\.1|gpt-5)/.test(name);
}

function modelLines() {
  return IN_STOCK_WATCHES.map((watch) => `- ${watch.id}: ${watch.name}. ${watch.visual}`);
}

export function watchVisionInstructions() {
  return [
    "You identify one watch in a customer photo for the VAULT13 shop.",
    "Photos may be in a box, in a hand, at an angle, or copied from another website. Ignore the box color, gloves, tags, and the page around the watch. Match the brand text, dial color, and bezel.",
    "Reply with JSON only: {\"modelId\": string|null, \"confidence\": number, \"candidates\": string[], \"otherWatch\": boolean, \"otherName\": string|null}.",
    "confidence is from 0 to 1. Set modelId and confidence at least 0.8 when the brand, dial color, and bezel clearly match one model.",
    "When the brand is clear but two in-stock variants are equally likely, set modelId to null, put those two ids in candidates, and set confidence at least 0.5.",
    "Never guess. If the photo is unclear, set modelId to null, candidates to [], otherWatch to false, and confidence below 0.4.",
    "If the photo is clearly a watch that is not in the list, set modelId to null, candidates to [], otherWatch to true, confidence at least 0.7, and otherName to a short model name with no price and no digits.",
    "In-stock models:",
    ...modelLines(),
  ].join("\n");
}

export function watchBrandInstructions() {
  return [
    "Name the watch brand in this customer photo. Reply with JSON only.",
    "JSON shape: {\"brand\": string|null, \"confidence\": number, \"otherWatch\": boolean, \"otherName\": string|null}.",
    `brand is one of ${WATCH_BRANDS.join(", ")}, or null.`,
    "Read the logo and the dial text. A colored box, a hand, an angle, or a website screenshot does not change the brand. A green Rolex box is still Rolex.",
    "Set otherWatch to true only when the watch is clearly a different model than the in-stock list, such as a Rolex Yacht-Master. Do not set otherWatch just because the photo is not a studio catalog shot.",
    "If you cannot read a brand, set brand to null, otherWatch to false, and confidence below 0.4.",
    "In-stock models:",
    ...modelLines(),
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
  const rawCandidates = Array.isArray(record.candidates) ? record.candidates : [];
  const candidates: string[] = [];
  for (const candidate of rawCandidates) {
    const id = resolveModelId(candidate);
    if (id && !candidates.includes(id)) candidates.push(id);
    if (candidates.length === 3) break;
  }
  return {
    modelId: resolveModelId(record.modelId),
    confidence: clampConfidence(record.confidence),
    otherWatch: record.otherWatch === true,
    otherName: otherName || null,
    candidates,
  };
}

export function parseWatchBrand(content: string | null): {
  brand: WatchBrand | null;
  confidence: number;
  otherWatch: boolean;
  otherName: string | null;
} | null {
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
  const rawBrand = typeof record.brand === "string" ? record.brand.trim().toLowerCase() : "";
  const brand = WATCH_BRANDS.find((item) => rawBrand === item || rawBrand.startsWith(`${item} `)) ?? null;
  const otherName = typeof record.otherName === "string" ? record.otherName.trim().slice(0, 80) : "";
  return {
    brand,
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

function referenceParts(brand: WatchBrand): VisionContentPart[] {
  const parts: VisionContentPart[] = [];
  for (const ref of refsForBrand(brand)) {
    const url = watchRefImageUrl(ref.file);
    if (!url) continue;
    parts.push({
      type: "text",
      text: `Reference ${ref.file}. Model ids: ${ref.modelIds.join(", ")}. ${ref.note}`,
    });
    parts.push({ type: "image_url", image_url: { url } });
  }
  return parts;
}

async function completeVision(
  settings: VisionSettings,
  messages: { role: string; content: string | VisionContentPart[] }[],
) {
  const baseBody = { model: settings.model, temperature: 0, messages };
  let response = await postVision(settings, { ...baseBody, response_format: { type: "json_object" } });
  if (response.status === 400) response = await postVision(settings, baseBody);
  if (!response.ok) {
    const detail = redact(await response.text().catch(() => ""), settings.apiKey);
    console.warn(`[instagram] vision request failed: ${response.status} ${detail}`);
    return null;
  }
  const payload = await response.json() as { choices?: { message?: { content?: unknown } }[] };
  return readText(payload.choices?.[0]?.message?.content);
}

export function createWatchVision() {
  const settings = visionSettings();
  if (!settings) return null;

  return {
    async identify(imageUrl: string): Promise<WatchVisionMatch | null> {
      if (!/^https:\/\/\S+$/i.test(imageUrl)) return null;
      const customer: VisionContentPart[] = [
        { type: "text", text: "Customer photo. Ignore the box, hand, angle, and website around the watch." },
        { type: "image_url", image_url: { url: imageUrl } },
      ];
      try {
        const brandText = await completeVision(settings, [
          { role: "system", content: watchBrandInstructions() },
          { role: "user", content: customer },
        ]);
        const brand = parseWatchBrand(brandText);
        if (!brand?.brand) {
          return {
            modelId: null,
            confidence: brand?.confidence ?? 0,
            otherWatch: brand?.otherWatch === true,
            otherName: brand?.otherName ?? null,
            candidates: [],
          };
        }
        const references = referenceParts(brand.brand);
        const compared = await completeVision(settings, [
          { role: "system", content: watchVisionInstructions() },
          {
            role: "user",
            content: [
              ...customer,
              {
                type: "text",
                text: `The brand looks like ${brand.brand}. Compare the customer photo with these labeled reference photos of that brand only. Match dial color and bezel, not the box.`,
              },
              ...references,
            ],
          },
        ]);
        return parseWatchVision(compared);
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
