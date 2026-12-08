export type DraftStep =
  | "product"
  | "color"
  | "size"
  | "quantity"
  | "name"
  | "phone"
  | "address"
  | "confirm";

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
  awaiting?: DraftStep;
};

export function blankDraft(): Draft {
  return {};
}
