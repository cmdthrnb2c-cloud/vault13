import type { InstagramAttachment } from "@/lib/instagram/types";

const MAX_MEDIA_BYTES = 25 * 1024 * 1024;
const ALLOWED_HOST_SUFFIXES = [
  ".facebook.com",
  ".fbcdn.net",
  ".instagram.com",
  ".cdninstagram.com",
  ".fbsbx.com",
  ".meta.com",
];

export type MediaAccessResult =
  | { ok: true; dataUrl: string; contentType: string; bytes: number }
  | { ok: false; error: "invalid_url" | "inaccessible" | "unsupported" | "too_large" | "timeout" };

function allowedMediaUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    if (
      !ALLOWED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix)) &&
      !["facebook.com", "fbcdn.net", "instagram.com", "cdninstagram.com", "fbsbx.com", "meta.com"].includes(host)
    ) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

function supportedImageType(value: string | null) {
  const type = value?.split(";")[0]?.trim().toLowerCase() ?? "";
  return ["image/jpeg", "image/png", "image/webp", "image/x-icon", "image/vnd.microsoft.icon"].includes(type)
    ? type
    : null;
}

export async function fetchMediaDataUrl(
  attachment: InstagramAttachment,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 8000,
): Promise<MediaAccessResult> {
  let current = allowedMediaUrl(attachment.url);
  if (!current) return { ok: false, error: "invalid_url" };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    for (let redirects = 0; redirects <= 3; redirects += 1) {
      const response = await fetchImpl(current.toString(), {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location");
        if (!location || redirects === 3) return { ok: false, error: "inaccessible" };
        const next = allowedMediaUrl(new URL(location, current).toString());
        if (!next) return { ok: false, error: "invalid_url" };
        current = next;
        continue;
      }
      if (!response.ok) return { ok: false, error: "inaccessible" };

      const contentType = supportedImageType(response.headers.get("content-type"));
      if (!contentType) return { ok: false, error: "unsupported" };
      const contentLength = Number(response.headers.get("content-length") ?? "");
      if (Number.isFinite(contentLength) && contentLength > MAX_MEDIA_BYTES) {
        return { ok: false, error: "too_large" };
      }

      const bytes = await response.arrayBuffer();
      if (bytes.byteLength > MAX_MEDIA_BYTES) return { ok: false, error: "too_large" };
      const base64 = Buffer.from(bytes).toString("base64");
      return {
        ok: true,
        dataUrl: `data:${contentType};base64,${base64}`,
        contentType,
        bytes: bytes.byteLength,
      };
    }
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      return { ok: false, error: "timeout" };
    }
    return { ok: false, error: "inaccessible" };
  } finally {
    clearTimeout(timeout);
  }

  return { ok: false, error: "inaccessible" };
}
