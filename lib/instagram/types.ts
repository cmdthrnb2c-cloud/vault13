export type DraftStep =
  | "product"
  | "color"
  | "size"
  | "quantity"
  | "name"
  | "phone"
  | "address"
  | "delivery"
  | "confirm"
  | "details";

export type WatchChoice = {
  label: string;
  price: number;
};

export type ConversationTurn = {
  role: "customer" | "bot" | "admin";
  text: string;
  createdAt?: string | number | null;
};

export type InstagramAttachment = {
  type: string;
  url: string;
  caption?: string;
  permalink?: string;
  mediaId?: string;
  metadata?: Record<string, string | number | boolean>;
};

export type InstagramReferral = {
  source?: string;
  type?: string;
  adId?: string;
  referralId?: string;
  clickId?: string;
  adTitle?: string;
  adImageUrl?: string;
  postId?: string;
  linkUrl?: string;
};

export type MediaEvidence = {
  attachmentType: string;
  accessible: boolean;
  visibleWatch: boolean;
  observations: string[];
  visibleProductName?: string;
  visibleColor?: string;
  designFeatures?: string[];
  confidence: number;
  intent?: "price" | "availability" | "pictures" | "unknown";
  candidateProductIds?: number[];
  caption?: string;
  permalink?: string;
  mediaId?: string;
};

export type ConversationContext = {
  currentProductId?: number;
  selectedColor?: string;
  selectedSize?: string;
  selectedQuantity?: number;
  budget?: number;
  unresolvedQuestion?: string;
  lastIntent?: string;
  mediaEvidence?: {
    attachmentTypes: string[];
    observations: string[];
    candidateProductIds: number[];
    confidence: number;
  };
  confirmed: Record<string, string | number>;
  assumptions: Record<string, string | number>;
};

export function blankConversationContext(): ConversationContext {
  return { confirmed: {}, assumptions: {} };
}

export type Draft = {
  id?: string;
  review?: { code: string; issuedAt: number; promptId?: number };
  detailsStartedAt?: number;
  productId?: number;
  color?: string;
  size?: string;
  quantity?: number;
  customerName?: string;
  phone?: string;
  address?: string;
  delivery?: "regular" | "express";
  awaiting?: DraftStep;
  watchLabel?: string;
  watchPrice?: number;
  watchChoices?: WatchChoice[];
  replyScript?: "latin" | "cyrillic";
};

export function blankDraft(): Draft {
  return {};
}
