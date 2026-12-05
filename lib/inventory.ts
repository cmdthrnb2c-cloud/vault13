import { normalizeAvailability } from "@/lib/commerce";

export type ProductVariant = {
  color: string;
  price?: number;
  images: string[];
  availability: "IN_STOCK" | "PREORDER";
  sizes: { size: string; stock: number }[];
};

export type InventoryProduct = {
  id: number;
  name: string;
  category: string;
  price: string | number;
  image: string;
  images?: string[];
  videos?: string[];
  store?: "watches" | "culture" | string;
  stock: number;
  availability?: string | null;
  description?: string | null;
  variants?: ProductVariant[] | null;
  low_stock_threshold?: number | null;
  listing_status?: "available" | "sold_out" | string | null;
};

export type OrderLine = {
  product_id: number;
  name: string;
  category: string;
  price: number;
  image: string;
  availability: "IN_STOCK" | "PREORDER";
  quantity: number;
  variant_color: string | null;
  variant_size: string | null;
};

export type AdminOrderItem = {
  id?: number;
  product_id?: number;
  name?: string;
  price?: number;
  quantity?: number;
  variant_color?: string | null;
  variant_size?: string | null;
  availability?: string;
  image?: string;
};

export type AdminOrder = {
  id: number;
  customer_name: string;
  customer_phone: string;
  customer_address: string;
  payment_method: string;
  payment_status?: string;
  order_status?: string;
  inventory_issue?: boolean;
  has_preorder?: boolean;
  expected_arrival_at?: string | null;
  is_overdue?: boolean;
  items: AdminOrderItem[];
  total: number | string;
  created_at: string;
  source?: string | null;
  channel?: string | null;
  stock_reserved?: boolean;
  stock_expires_at?: string | null;
  notes?: string | null;
  currency?: string | null;
  paid_at?: string | null;
};

export type StockAlert = {
  id: number;
  product_id: number;
  product_name: string;
  variant_color?: string | null;
  variant_size?: string | null;
  stock: number;
  threshold: number;
  created_at: string;
  acknowledged_at?: string | null;
};

export type LowStockLine = {
  key: string;
  productId: number;
  name: string;
  variantColor: string | null;
  variantSize: string | null;
  stock: number;
  threshold: number;
};

type StockSource = {
  stock?: number | null;
  availability?: string | null;
  variants?: ProductVariant[] | null;
};

export function variantList(product: StockSource) {
  return Array.isArray(product.variants) ? product.variants : [];
}

export function sellableStock(product: StockSource) {
  const variants = variantList(product);
  if (variants.length === 0) {
    return Math.max(0, Number(product.stock ?? 0) || 0);
  }

  return variants.reduce((sum, variant) => {
    if (variant.availability === "PREORDER") return sum;
    return sum + (variant.sizes ?? []).reduce(
      (sizeSum, size) => sizeSum + Math.max(0, Number(size.stock) || 0),
      0
    );
  }, 0);
}

export function hasPreorderOption(product: StockSource) {
  if (normalizeAvailability(product.availability) === "PREORDER") return true;
  return variantList(product).some((variant) => variant.availability === "PREORDER");
}

export function lowStockThreshold(product: { low_stock_threshold?: number | null }) {
  const threshold = Number(product.low_stock_threshold);
  return Number.isSafeInteger(threshold) && threshold >= 0 ? threshold : 2;
}

export function lowStockLines(products: InventoryProduct[]) {
  const lines: LowStockLine[] = [];

  for (const product of products) {
    const threshold = lowStockThreshold(product);
    const variants = variantList(product);

    if (variants.length > 0) {
      variants.forEach((variant, variantIndex) => {
        if (variant.availability === "PREORDER") return;
        (variant.sizes ?? []).forEach((size, sizeIndex) => {
          const stock = Math.max(0, Number(size.stock) || 0);
          if (stock <= threshold) {
            lines.push({
              key: `${product.id}:${variantIndex}:${sizeIndex}`,
              productId: product.id,
              name: product.name,
              variantColor: variant.color || null,
              variantSize: size.size || null,
              stock,
              threshold,
            });
          }
        });
      });
      continue;
    }

    if (normalizeAvailability(product.availability) === "PREORDER") continue;
    const stock = Math.max(0, Number(product.stock) || 0);
    if (stock <= threshold) {
      lines.push({
        key: String(product.id),
        productId: product.id,
        name: product.name,
        variantColor: null,
        variantSize: null,
        stock,
        threshold,
      });
    }
  }

  return lines.sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name));
}

export function errorText(error: unknown) {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return String(error);
}

export function mapInventoryError(error: unknown) {
  const details = errorText(error);
  const stockLabel = details.split("INSUFFICIENT_STOCK:").pop()?.split("\n")[0]?.trim();

  if (details.includes("INSUFFICIENT_STOCK")) {
    return {
      status: 409,
      error: stockLabel
        ? `${stockLabel}: үлдэгдэл хүрэлцэхгүй байна.`
        : "Үлдэгдэл хүрэлцэхгүй байна. Захиалга хадгалагдаагүй.",
      details,
    };
  }

  if (details.includes("PAYMENT_REQUIRED")) {
    return {
      status: 409,
      error: "Төлбөр баталгаажаагүй тул захиалгыг боловсруулах боломжгүй.",
      details,
    };
  }

  if (details.includes("PAYMENT_REVERT")) {
    return {
      status: 409,
      error: "Баталгаажсан төлбөрийн төлөвийг буцаах боломжгүй.",
      details,
    };
  }

  if (
    details.includes("VARIANT_NOT_FOUND") ||
    details.includes("PRODUCT_NOT_FOUND") ||
    details.includes("INCOMPLETE_VARIANT")
  ) {
    return {
      status: 409,
      error: "Бараа эсвэл сонгосон өнгө/размер олдсонгүй.",
      details,
    };
  }

  if (details.includes("INVALID_IDEMPOTENCY")) {
    return {
      status: 400,
      error: "Захиалгын давхардал хамгаалах түлхүүр буруу байна.",
      details,
    };
  }

  if (details.includes("TOTAL_MISMATCH") || details.includes("INVALID_ORDER") || details.includes("INVALID_ITEM")) {
    return {
      status: 400,
      error: "Захиалгын мэдээлэл буруу байна.",
      details,
    };
  }

  return null;
}
