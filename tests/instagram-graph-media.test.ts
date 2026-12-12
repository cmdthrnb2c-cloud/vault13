import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchInstagramPostDetails } from "@/lib/instagram/graph";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("shared Instagram post metadata", () => {
  it("uses Graph API caption and permalink when the webhook omitted them", async () => {
    vi.stubEnv("INSTAGRAM_ACCESS_TOKEN", "test-access-token");
    vi.stubEnv("META_GRAPH_VERSION", "v99.0");
    const fetchSpy = vi.fn(async () => Response.json({
      caption: "OMEGA Seamaster",
      permalink: "https://instagram.com/p/post123",
    }));
    vi.stubGlobal("fetch", fetchSpy);

    const attachment = await fetchInstagramPostDetails({
      type: "ig_post", url: "https://lookaside.instagram.com/post.jpg", mediaId: "12345",
    });

    expect(attachment).toMatchObject({ caption: "OMEGA Seamaster", permalink: "https://instagram.com/p/post123" });
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://graph.facebook.com/v99.0/12345?fields=caption,permalink",
      expect.objectContaining({ headers: { Authorization: "Bearer test-access-token" } }),
    );
  });

  it("skips Graph API lookups when there is no access token or media id", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const attachment = { type: "ig_post", url: "https://lookaside.instagram.com/post.jpg" };

    await expect(fetchInstagramPostDetails(attachment)).resolves.toBe(attachment);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
