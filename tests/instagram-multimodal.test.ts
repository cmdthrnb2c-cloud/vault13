import { afterEach, describe, expect, it, vi } from "vitest";
import { createShopAi } from "@/lib/instagram/ai";
import { formatMnt } from "@/lib/instagram/money";
import { XAI_DEFAULT_VISION_MODEL } from "@/lib/instagram/model-capabilities";
import type { BotProduct } from "@/lib/instagram/catalog";
import { fetchMediaDataUrl } from "@/lib/instagram/media";
import { readInboundMessages } from "@/lib/instagram/payload";
import { blankConversationContext, type InstagramAttachment } from "@/lib/instagram/types";
import { sellerSystemPrompt, sellerUserPayload } from "@/lib/instagram/seller-turn";

const omega: BotProduct = {
  id: 10,
  name: "OMEGA SEAMASTER",
  category: "WATCHES",
  price: 350000,
  image: "",
  images: [],
  description: "Автомат механизмтэй",
  stock: 5,
  availability: "IN_STOCK",
  listingStatus: "available",
  variants: [],
};

const imageAttachment: InstagramAttachment = {
  type: "image",
  url: "https://lookaside.instagram.com/image.jpg",
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Instagram multimodal payload parsing", () => {
  it("preserves documented attachment types and optional metadata only when present", () => {
    const messages = readInboundMessages({
      object: "instagram",
      entry: [{
        messaging: [{
          sender: { id: "customer" },
          recipient: { id: "business" },
          message: {
            mid: "m1",
            text: "ene bga yu?",
            attachments: [
              {
                type: "image",
                payload: { url: "https://lookaside.instagram.com/image.jpg" },
              },
              {
                type: "ig_post",
                payload: {
                  url: "https://lookaside.instagram.com/post.jpg",
                  caption: "Omega",
                  permalink: "https://instagram.com/p/abc",
                  media_id: "media-123",
                  media_product_type: "feed",
                },
              },
            ],
          },
        }],
      }],
    });

    expect(messages).toHaveLength(1);
    expect(messages[0].attachments).toEqual([
      { type: "image", url: "https://lookaside.instagram.com/image.jpg" },
      {
        type: "ig_post",
        url: "https://lookaside.instagram.com/post.jpg",
        caption: "Omega",
        permalink: "https://instagram.com/p/abc",
        mediaId: "media-123",
        metadata: { media_product_type: "feed" },
      },
    ]);
    expect(messages[0]).toMatchObject({ isEcho: false, appId: null, referral: null });
  });

  it("preserves ad referrals and story mentions without a media URL", () => {
    const [message] = readInboundMessages({
      object: "instagram",
      entry: [{
        messaging: [{
          sender: { id: "customer" },
          recipient: { id: "business" },
          referral: { source: "ADS", type: "OPEN_THREAD", ad_id: "123", ctwa_clid: "click" },
          message: {
            mid: "story-1",
            attachments: [{ type: "story_mention", payload: { text: "OMEGA", id: "story-media" } }],
          },
        }],
      }],
    });

    expect(message.referral).toEqual({ source: "ADS", type: "OPEN_THREAD", adId: "123", clickId: "click" });
    expect(message.attachments).toEqual([{ type: "story_mention", url: "", caption: "OMEGA", mediaId: "story-media" }]);
  });

  it("stores message-less ad referrals as context and retains ads_context_data", () => {
    const [message] = readInboundMessages({
      object: "instagram",
      entry: [{ messaging: [{
        sender: { id: "customer" },
        recipient: { id: "business" },
        timestamp: 1234,
        referral: {
          source: "ADS",
          type: "OPEN_THREAD",
          ads_context_data: {
            ad_title: "Omega Diver",
            photo_url: "https://lookaside.instagram.com/ad.jpg",
            post_id: "post-77",
            link_url: "https://instagram.com/p/post-77",
          },
        },
      }] }],
    });

    expect(message).toMatchObject({
      contextOnly: true,
      referral: {
        source: "ADS",
        adTitle: "Omega Diver",
        adImageUrl: "https://lookaside.instagram.com/ad.jpg",
        postId: "post-77",
        linkUrl: "https://instagram.com/p/post-77",
      },
    });
  });

  it("extracts a story from reply_to.story", () => {
    const [message] = readInboundMessages({
      object: "instagram",
      entry: [{ messaging: [{
        sender: { id: "customer" }, recipient: { id: "business" },
        message: {
          mid: "story-reply-1",
          text: "ene tsag",
          reply_to: { mid: "story-mid", story: { id: "story-mid", url: "https://lookaside.instagram.com/story.jpg", caption: "Omega story" } },
        },
      }] }],
    });
    expect(message.attachments).toContainEqual({ type: "ig_story", url: "https://lookaside.instagram.com/story.jpg", caption: "Omega story", mediaId: "story-mid" });
  });

  it("keeps echo metadata for the webhook to suppress owner replies", () => {
    const [message] = readInboundMessages({
      object: "instagram",
      entry: [{ messaging: [{
        sender: { id: "business" }, recipient: { id: "customer" }, app_id: "manual-inbox",
        message: { mid: "echo-1", text: "Owner response", is_echo: true },
      }] }],
    });
    expect(message).toMatchObject({ isEcho: true, appId: "manual-inbox", senderId: "business", recipientId: "customer" });
  });

  it("fetches only bounded HTTPS Meta/Instagram image media", async () => {
    const fetchImpl = vi.fn(async () => new Response(
      Uint8Array.from([1, 2, 3]),
      {
        status: 200,
        headers: {
          "content-type": "image/jpeg",
          "content-length": "3",
        },
      },
    ));
    const result = await fetchMediaDataUrl(
      imageAttachment,
      fetchImpl as unknown as typeof fetch,
    );

    expect(result).toEqual({
      ok: true,
      dataUrl: "data:image/jpeg;base64,AQID",
      contentType: "image/jpeg",
      bytes: 3,
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      imageAttachment.url,
      expect.objectContaining({ method: "GET", redirect: "manual" }),
    );

    await expect(fetchMediaDataUrl({
      type: "image",
      url: "http://lookaside.instagram.com/image.jpg",
    }, fetchImpl as unknown as typeof fetch)).resolves.toEqual({
      ok: false,
      error: "invalid_url",
    });
  });
});

describe("vision provider abstraction", () => {
  it("sends a customer photo to the default xAI vision model, not grok-3-mini", async () => {
    vi.stubEnv("AI_PROVIDER", "xai");
    vi.stubEnv("AI_API_KEY", "test-key");
    vi.stubEnv("AI_MODEL", "grok-3-mini");
    delete process.env.AI_VISION_MODEL;
    const models: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === imageAttachment.url) {
        return new Response(Uint8Array.from([1, 2, 3]), {
          headers: { "content-type": "image/jpeg" },
        });
      }
      const body = JSON.parse(String(init?.body ?? "{}")) as { model?: string };
      models.push(body.model ?? "");
      return Response.json({
        choices: [{ message: { content: JSON.stringify({
          visibleWatch: true,
          observations: ["Two-tone Rolex Datejust"],
          visibleProductName: "ROLEX GOLD",
          confidence: 0.9,
        }) } }],
      });
    });

    const ai = createShopAi();
    const [evidence] = await ai!.analyzeMedia([imageAttachment], "ene baigaa yu");

    expect(evidence).toMatchObject({ accessible: true, visibleWatch: true, visibleProductName: "ROLEX GOLD" });
    expect(models).toEqual([XAI_DEFAULT_VISION_MODEL]);
    expect(models).not.toContain("grok-3-mini");
  });

  it("sends a data URL to the configured vision model and parses visual evidence", async () => {
    vi.stubEnv("AI_PROVIDER", "grok");
    vi.stubEnv("AI_API_KEY", "test-key");
    vi.stubEnv("AI_BASE_URL", "https://api.x.ai/v1");
    vi.stubEnv("AI_MODEL", "grok-text");
    vi.stubEnv("AI_VISION_MODEL", "grok-vision-test");
    vi.stubEnv("AI_VISION_API_KEY", "vision-key");
    vi.stubEnv("AI_VISION_BASE_URL", "https://vision.example/v1");

    const requests: { url: string; body: Record<string, unknown>; authorization: string | null }[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (requests.length === 0) {
        requests.push({ url, body: {}, authorization: new Headers(init?.headers).get("authorization") });
        return new Response(Uint8Array.from([1, 2, 3]), {
          headers: { "content-type": "image/jpeg" },
        });
      }
      requests.push({
        url,
        body: JSON.parse(String(init?.body)) as Record<string, unknown>,
        authorization: new Headers(init?.headers).get("authorization"),
      });
      return Response.json({
        choices: [{ message: { content: JSON.stringify({
          visibleWatch: true,
          observations: ["A stainless steel watch"],
          visibleProductName: "OMEGA SEAMASTER",
          visibleColor: "black",
          designFeatures: ["round dial"],
          confidence: 0.9,
          intent: "price",
        }) } }],
      });
    });

    const ai = createShopAi();
    const result = await ai!.analyzeMedia(
      [imageAttachment],
      "une?",
      [],
      blankConversationContext(),
    );

    expect(result).toMatchObject([{
      attachmentType: "image",
      accessible: true,
      visibleWatch: true,
      visibleProductName: "OMEGA SEAMASTER",
      visibleColor: "black",
      confidence: 0.9,
      intent: "price",
    }]);
    expect(requests).toHaveLength(2);
    expect(requests[1].url).toBe("https://vision.example/v1/chat/completions");
    expect(requests[1].authorization).toBe("Bearer vision-key");
    expect(requests[1].body).toBeDefined();
    expect(requests[1].body.model).toBe("grok-vision-test");
    const messages = requests[1].body.messages as { content: { type: string; image_url?: { url?: string }; text?: string }[] }[];
    expect(messages[0].content[1]).toMatchObject({
      type: "image_url",
      image_url: { url: "data:image/jpeg;base64,AQID", detail: "high" },
    });
    expect(messages[0].content[0].type).toBe("text");
  });

  it("retries one transient vision response", async () => {
    vi.stubEnv("AI_PROVIDER", "grok");
    vi.stubEnv("AI_API_KEY", "test-key");
    vi.stubEnv("AI_BASE_URL", "https://api.x.ai/v1");
    vi.stubEnv("AI_MODEL", "grok-test");
    vi.stubEnv("AI_VISION_MODEL", "grok-test-vision");

    let imageFetched = false;
    let visionCalls = 0;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      if (String(input) === imageAttachment.url) {
        imageFetched = true;
        return new Response(Uint8Array.from([1, 2, 3]), {
          headers: { "content-type": "image/jpeg" },
        });
      }
      expect(imageFetched).toBe(true);
      visionCalls += 1;
      if (visionCalls === 1) return new Response("busy", { status: 503, headers: { "retry-after": "0" } });
      return Response.json({ choices: [{ message: { content: JSON.stringify({ visibleWatch: true, confidence: 0.9 }) } }] });
    });

    const ai = createShopAi();
    const evidence = await ai!.analyzeMedia([imageAttachment], "ene yu ve?");

    expect(visionCalls).toBe(2);
    expect(evidence).toMatchObject([{ accessible: true, visibleWatch: true, confidence: 0.9 }]);
  });
});


describe("seller grounding for media and context", () => {
  it("tells the seller to treat visual matches as candidates and clarify uncertainty", () => {
    const prompt = sellerSystemPrompt("knowledge");
    expect(prompt).toContain("without asking them to name it again");
    expect(prompt).toContain("ask one clear question when the reference is uncertain");
  });

  it("passes prior context alongside the live catalog", () => {
    const payload = JSON.parse(sellerUserPayload({
      text: "ter ni?", turns: [], catalog: [omega],
      context: { currentProductId: omega.id, lastIntent: "price", unresolvedQuestion: "зураг",
        mediaEvidence: { attachmentTypes: ["image"], observations: ["Possible OMEGA SEAMASTER"], candidateProductIds: [omega.id], confidence: 0.8 },
        confirmed: {}, assumptions: {} },
    })) as Record<string, unknown>;
    expect(payload.conversationContext).toMatchObject({ currentProductId: omega.id, lastIntent: "price", mediaEvidence: { candidateProductIds: [omega.id] } });
    expect(payload.liveCatalog).toEqual([{
      id: omega.id,
      availability: omega.availability,
      listingStatus: omega.listingStatus,
      variants: omega.variants,
      name: omega.name,
      price: omega.price,
      priceText: formatMnt(omega.price),
      stock: omega.stock,
    }]);
  });
});
