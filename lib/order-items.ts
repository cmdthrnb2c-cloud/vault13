import { listedSoldOut, normalizeAvailability, parsePrice } from "@/lib/commerce";
import type { OrderLine, ProductVariant } from "@/lib/inventory";

export type RequestedLine = {
  id?: unknown;
  quantity?: unknown;
  variantColor?: unknown;
  variantSize?: unknown;
};

export type CatalogProduct = {
  id: number;
  name: string;
  category: string;
  price: number | string;
  image: string;
  stock: number;
  availability?: string | null;
  variants?: ProductVariant[] | null;
  listing_status?: string | null;
};

export function resolveOrderItems(products: CatalogProduct[], requestedItems: RequestedLine[]) {
  const productIds = new Set<number>();

  for (const item of requestedItems) {
    const id = Number(item.id);
    const quantity = Number(item.quantity);
    if (
      !Number.isSafeInteger(id) || id <= 0 ||
      !Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 99
    ) {
      return { error: "Сагсны барааны мэдээлэл буруу байна.", status: 400 as const };
    }
    productIds.add(id);
  }

  if (products.length !== productIds.size) {
    return { error: "Сагсанд байхгүй болсон бараа байна.", status: 409 as const };
  }

  const productMap = new Map(products.map((product) => [product.id, product]));
  const items: OrderLine[] = [];
  const requestedStock = new Map<string, number>();

  for (const requested of requestedItems) {
    const product = productMap.get(Number(requested.id));
    if (!product) {
      return { error: "Бараа олдсонгүй.", status: 409 as const };
    }

    if (listedSoldOut(product)) {
      return { error: `${product.name} одоогоор дууссан.`, status: 409 as const };
    }

    const quantity = Number(requested.quantity);
    const variants = Array.isArray(product.variants) ? product.variants : [];
    const variantCategory = variants.length > 0;
    let availability = normalizeAvailability(product.availability);
    let price = parsePrice(product.price);
    let image = product.image;
    let variantColor: string | null = null;
    let variantSize: string | null = null;

    if (variantCategory) {
      const color = typeof requested.variantColor === "string" ? requested.variantColor.trim() : "";
      const size = typeof requested.variantSize === "string" ? requested.variantSize.trim() : "";
      if (!color || !size) {
        return { error: `${product.name}: өнгө болон размер сонгоно уу.`, status: 400 as const };
      }

      const variant = variants.find((entry) => entry.color === color);
      if (!variant) {
        return { error: `${product.name}: сонгосон өнгө олдсонгүй.`, status: 409 as const };
      }

      const sizeEntry = variant.sizes?.find((entry) => entry.size === size);
      if (!sizeEntry) {
        return { error: `${product.name}: сонгосон размер олдсонгүй.`, status: 409 as const };
      }

      availability = normalizeAvailability(variant.availability);
      if (availability === "IN_STOCK") {
        const stockKey = `${product.id}:${color}:${size}`;
        const accumulated = (requestedStock.get(stockKey) ?? 0) + quantity;
        if (!Number.isSafeInteger(Number(sizeEntry.stock)) || Number(sizeEntry.stock) < accumulated) {
          return {
            error: `${product.name} / ${color} / ${size}: үлдэгдэл хүрэлцэхгүй байна.`,
            status: 409 as const,
          };
        }
        requestedStock.set(stockKey, accumulated);
      }

      if (variant.price !== undefined) price = parsePrice(variant.price);
      image = variant.images?.[0] || product.image;
      variantColor = color;
      variantSize = size;
    } else if (availability === "IN_STOCK") {
      const stockKey = `product:${product.id}`;
      const accumulated = (requestedStock.get(stockKey) ?? 0) + quantity;
      if (!Number.isSafeInteger(Number(product.stock)) || Number(product.stock) < accumulated) {
        return {
          error: `${product.name} барааны үлдэгдэл хүрэлцэхгүй байна.`,
          status: 409 as const,
        };
      }
      requestedStock.set(stockKey, accumulated);
    }

    if (price === null || price <= 0) {
      return { error: `${product.name} барааны үнэ буруу тохируулагдсан байна.`, status: 409 as const };
    }

    items.push({
      product_id: product.id,
      name: product.name,
      category: product.category,
      price,
      image,
      availability,
      quantity,
      variant_color: variantColor,
      variant_size: variantSize,
    });
  }

  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  if (!Number.isSafeInteger(total) || total <= 0) {
    return { error: "Захиалгын нийт дүн буруу байна.", status: 400 as const };
  }

  return {
    items,
    total,
    hasPreorder: items.some((item) => item.availability === "PREORDER"),
  };
}
