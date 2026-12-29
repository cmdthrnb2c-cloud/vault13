import type { InstagramAttachment } from "@/lib/instagram/types";

export function instagramTextBody(recipientId: string, text: string, humanAgent: boolean) {
  return {
    recipient: { id: recipientId },
    message: { text },
    ...(humanAgent ? { messaging_type: "MESSAGE_TAG" as const, tag: "HUMAN_AGENT" as const } : {}),
  };
}

function mediaBody(recipientId: string, type: "image" | "video", url: string, humanAgent: boolean) {
  return {
    recipient: { id: recipientId },
    message: {
      attachment: {
        type,
        payload: { url, is_reusable: true },
      },
    },
    ...(humanAgent ? { messaging_type: "MESSAGE_TAG" as const, tag: "HUMAN_AGENT" as const } : {}),
  };
}

export function instagramImageBody(recipientId: string, imageUrl: string, humanAgent: boolean) {
  return mediaBody(recipientId, "image", imageUrl, humanAgent);
}

function graphTarget() {
  const token = process.env.INSTAGRAM_ACCESS_TOKEN?.trim() ?? "";
  const accountId = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID?.trim() ?? "";
  const version = process.env.META_GRAPH_VERSION?.trim() || "v21.0";
  if (!token || !accountId || !/^\d+$/.test(accountId)) return null;
  return {
    token,
    url: `https://graph.facebook.com/${version}/${accountId}/messages`,
  };
}

export function instagramSendingConfigured() {
  return graphTarget() !== null;
}

export async function fetchInstagramPostDetails(attachment: InstagramAttachment): Promise<InstagramAttachment> {
  const token = process.env.INSTAGRAM_ACCESS_TOKEN?.trim() ?? "";
  const mediaId = attachment.mediaId?.trim() ?? "";
  if (!token || !/^\d+$/.test(mediaId) || (attachment.caption && attachment.permalink)) return attachment;
  const version = process.env.META_GRAPH_VERSION?.trim() || "v21.0";
  try {
    const response = await fetch(
      `https://graph.facebook.com/${version}/${mediaId}?fields=caption,permalink`,
      {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(2500),
      },
    );
    if (!response.ok) return attachment;
    const payload = await response.json() as { caption?: unknown; permalink?: unknown };
    return {
      ...attachment,
      ...(attachment.caption || typeof payload.caption !== "string" ? {} : { caption: payload.caption.slice(0, 500) }),
      ...(attachment.permalink || typeof payload.permalink !== "string" ? {} : { permalink: payload.permalink.slice(0, 500) }),
    };
  } catch {
    return attachment;
  }
}

async function postGraph(url: string, token: string, body: unknown) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });

  if (response.ok) {
    let messageId: string | null = null;
    try {
      const payload = await response.json() as { message_id?: string };
      if (typeof payload.message_id === "string" && payload.message_id.trim()) {
        messageId = payload.message_id.trim();
      }
    } catch {
      messageId = null;
    }
    return { ok: true as const, messageId };
  }
  let detail = `Instagram ${response.status}`;
  try {
    const payload = await response.json() as { error?: { message?: string } };
    if (payload.error?.message) detail = payload.error.message.slice(0, 300);
  } catch {
    // The status is enough.
  }
  return { ok: false as const, error: detail };
}

async function postMessage(body: unknown) {
  const target = graphTarget();
  if (!target) return { ok: false as const, error: "Instagram илгээх токен тохируулаагүй байна." };
  return postGraph(target.url, target.token, body);
}

export async function sendPublicCommentReply(commentId: string, message: string) {
  const target = graphTarget();
  if (!/^\d+$/.test(commentId)) {
    return { ok: false as const, error: "Сэтгэгдлийн дугаар буруу байна." };
  }
  if (!target) return { ok: false as const, error: "Instagram илгээх токен тохируулаагүй байна." };
  const version = process.env.META_GRAPH_VERSION?.trim() || "v21.0";
  return postGraph(
    `https://graph.facebook.com/${version}/${commentId}/replies`,
    target.token,
    { message: message.slice(0, 1000) }
  );
}

export async function sendPrivateCommentReply(commentId: string, text: string) {
  if (!/^\d+$/.test(commentId)) {
    return { ok: false as const, error: "Сэтгэгдлийн дугаар буруу байна." };
  }
  return postMessage({
    recipient: { comment_id: commentId },
    message: { text: text.slice(0, 1000) },
  });
}

export async function sendOwnerHandoff(text: string) {
  const ownerId = process.env.OWNER_INSTAGRAM_USER_ID?.trim() ?? "";
  if (!ownerId) {
    return { ok: false as const, error: "OWNER_INSTAGRAM_USER_ID тохируулаагүй." };
  }
  return sendInstagramReply({
    recipientId: ownerId,
    text,
    imageUrls: [],
    humanAgent: process.env.INSTAGRAM_HUMAN_AGENT === "true",
  });
}

export async function sendInstagramReply(input: {
  recipientId: string;
  text: string;
  imageUrls: string[];
  videoUrls?: string[];
  humanAgent: boolean;
}) {
  if (!/^\d+$/.test(input.recipientId)) {
    return { ok: false as const, error: "Instagram хэрэглэгчийн дугаар буруу байна." };
  }

  const textResult = await postMessage(
    instagramTextBody(input.recipientId, input.text.slice(0, 1000), input.humanAgent)
  );
  if (!textResult.ok) return textResult;

  const files = [
    ...input.imageUrls.map(url => ({ type: "image" as const, url })),
    ...(input.videoUrls ?? []).map(url => ({ type: "video" as const, url })),
  ];
  const deliveredMedia: InstagramAttachment[] = [];
  for (const file of files.slice(0, 3)) {
    // Text has already been sent. Never rethrow a partial failure and replay
    // the entire turn, or record the remaining files as delivered.
    try {
      if (!/^https:\/\/\S+$/i.test(file.url)) throw new Error("Invalid media address");
      const body = mediaBody(input.recipientId, file.type, file.url, input.humanAgent);
      const result = await postMessage(body);
      if (!result.ok) return { ...textResult, deliveredMedia, mediaError: result.error };
      deliveredMedia.push({ ...file, ...(result.messageId ? { mediaId: result.messageId } : {}) });
    } catch {
      return { ...textResult, deliveredMedia, mediaError: "Instagram media transfer failed" };
    }
  }
  return { ...textResult, deliveredMedia, mediaError: null };
}
