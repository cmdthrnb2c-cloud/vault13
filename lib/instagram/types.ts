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
  role: "customer" | "bot";
  text: string;
};

export type Draft = {
  id?: string;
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
