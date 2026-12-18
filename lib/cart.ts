export function cartLineQuantity(quantity: unknown) {
  if (quantity === undefined || quantity === null || quantity === "") return 1;
  const value = Number(quantity);
  return Number.isSafeInteger(value) && value > 0 && value <= 99 ? value : 1;
}

export function cartUnitPrice(price: unknown) {
  const amount = parseInt(String(price ?? "").replace(/\D/g, ""), 10);
  return Number.isFinite(amount) ? amount : 0;
}

export function cartTotal(items: { price: unknown; quantity?: unknown }[]) {
  return items.reduce(
    (sum, item) => sum + cartUnitPrice(item.price) * cartLineQuantity(item.quantity),
    0
  );
}
