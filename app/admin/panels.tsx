"use client";

import { useEffect, useRef, useState } from "react";
import { adminFetch } from "@/lib/admin-browser";
import { formatMnt } from "@/lib/commerce";
import {
  lowStockLines,
  sellableStock,
  variantList,
  type AdminOrder,
  type InventoryProduct,
  type StockAlert,
} from "@/lib/inventory";
import type { DailySales } from "@/lib/sales";

export type AdminTab = "overview" | "inventory" | "orders" | "products" | "chat" | "settings";

const TABS: { id: AdminTab; label: string }[] = [
  { id: "overview", label: "Тойм" },
  { id: "inventory", label: "Нөөц" },
  { id: "orders", label: "Захиалга" },
  { id: "products", label: "Бараа" },
  { id: "chat", label: "Чат" },
  { id: "settings", label: "Тохиргоо" },
];

export function AdminTabs({
  tab,
  onChange,
  lowStockCount,
}: {
  tab: AdminTab;
  onChange: (tab: AdminTab) => void;
  lowStockCount: number;
}) {
  const selectedRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    selectedRef.current?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [tab]);

  return (
    <nav className="sticky top-0 z-20 -mx-6 mt-6 flex gap-2 overflow-x-auto border-y border-white/10 bg-black/95 px-6 py-3 backdrop-blur">
      {TABS.map((item) => (
        <button
          key={item.id}
          type="button"
          ref={tab === item.id ? selectedRef : undefined}
          onClick={() => onChange(item.id)}
          className={`shrink-0 min-h-11 rounded-full px-4 text-sm ${
            tab === item.id ? "bg-white text-black" : "border border-white/20 text-white/80"
          }`}
        >
          {item.label}
          {item.id === "inventory" && lowStockCount > 0 ? ` (${lowStockCount})` : ""}
        </button>
      ))}
    </nav>
  );
}

function variantLabel(color?: string | null, size?: string | null) {
  return [color, size].filter(Boolean).join(" / ");
}

export function OverviewPanel({
  products,
  sales,
  salesDate,
  onSalesDate,
  realtimeStatus,
  alerts,
  onAcknowledge,
  onOpenInventory,
}: {
  products: InventoryProduct[];
  sales: DailySales;
  salesDate: string;
  onSalesDate: (value: string) => void;
  realtimeStatus: "live" | "offline" | "connecting" | "unconfigured";
  alerts: StockAlert[];
  onAcknowledge: (id: number) => void;
  onOpenInventory: () => void;
}) {
  const lowStock = lowStockLines(products);
  const realtimeLabel = {
    live: "Шууд холбогдсон",
    offline: "Шууд холболт салсан",
    connecting: "Холбогдож байна",
    unconfigured: "Supabase түлхүүр тохируулаагүй",
  }[realtimeStatus];

  return (
    <div className="mt-8 space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Өнөөдрийн борлуулалт" value={formatMnt(sales.revenue)} detail="MNT" />
        <Stat label="Захиалга" value={String(sales.orders)} detail="Төлөгдсөн" />
        <Stat label="Ширхэг" value={String(sales.units)} detail="Зарагдсан" />
        <Stat label="Бага нөөц" value={String(lowStock.length)} detail={lowStock.length ? "Шалгах" : "Хэвийн"} />
      </div>

      <section className="border border-white/20 p-4 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs tracking-[0.2em] text-gray-500">MNT · УЛААНБААТАР</p>
            <h2 className="mt-2 text-xl font-bold">Өдрийн борлуулалт</h2>
          </div>
          <label className="text-sm text-gray-300">
            <span className="mb-2 block">Огноо</span>
            <input
              type="date"
              value={salesDate}
              onChange={(event) => onSalesDate(event.target.value)}
              className="min-h-11 w-full border border-white/20 bg-black px-3 text-base sm:w-auto"
            />
          </label>
        </div>
        <p className="mt-3 text-xs text-gray-500">
          Нөөцийн шинэчлэл: {realtimeLabel}. Төлөгдөөгүй болон цуцлагдсан захиалга орсонгүй.
        </p>
        {sales.topProducts.length === 0 ? (
          <p className="mt-6 text-sm text-gray-500">Энэ өдөр бүртгэгдсэн борлуулалт алга.</p>
        ) : (
          <ol className="mt-5 space-y-3">
            {sales.topProducts.map((product) => (
              <li key={`${product.name}-${product.variantColor}-${product.variantSize}`} className="flex items-start justify-between gap-3 border-t border-white/10 pt-3 text-sm">
                <span>
                  <span className="font-semibold">{product.name}</span>
                  {variantLabel(product.variantColor, product.variantSize) && (
                    <span className="mt-1 block text-gray-400">
                      {variantLabel(product.variantColor, product.variantSize)}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-right tabular-nums">
                  <span className="block">{product.units} ш</span>
                  <span className="text-gray-400">{formatMnt(product.revenue)}</span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <LowStockList lines={lowStock} alerts={alerts} onAcknowledge={onAcknowledge} onOpenInventory={onOpenInventory} />
    </div>
  );
}

function Stat({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="min-w-0 border border-white/20 p-4 sm:p-5">
      <p className="text-[11px] uppercase tracking-[0.14em] text-gray-500">{label}</p>
      <p className="mt-3 break-words text-2xl font-bold tabular-nums sm:text-3xl">{value}</p>
      <p className="mt-1 text-xs text-gray-500">{detail}</p>
    </div>
  );
}

export function LowStockList({
  lines,
  alerts,
  onAcknowledge,
  onOpenInventory,
}: {
  lines: ReturnType<typeof lowStockLines>;
  alerts: StockAlert[];
  onAcknowledge: (id: number) => void;
  onOpenInventory?: () => void;
}) {
  return (
    <section className="border border-white/20 p-4 sm:p-6" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">Бага нөөц</h2>
        {onOpenInventory && (
          <button type="button" onClick={onOpenInventory} className="min-h-11 border border-white/30 px-4 text-sm">
            Нөөц харах
          </button>
        )}
      </div>
      {lines.length === 0 ? (
        <p className="mt-4 text-sm text-emerald-300">Босгоос доош үлдэгдэл алга.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {lines.map((line) => (
            <li key={line.key} className="border-l-2 border-amber-400 pl-3 text-sm">
              <p className="font-semibold">{line.name}</p>
              <p className="text-amber-100">
                {variantLabel(line.variantColor, line.variantSize) || "Үндсэн үлдэгдэл"} — {line.stock} ш
                <span className="text-gray-400"> / босго {line.threshold}</span>
              </p>
            </li>
          ))}
        </ul>
      )}
      {alerts.length > 0 && (
        <div className="mt-6 border-t border-white/10 pt-4">
          <p className="text-xs uppercase tracking-[0.15em] text-gray-500">
            Мэдэгдлийн бүртгэл
          </p>
          <ul className="mt-3 space-y-3">
            {alerts.map((alert) => (
              <li key={alert.id} className="flex flex-col gap-2 border border-white/10 p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                <span>
                  {alert.product_name}
                  {variantLabel(alert.variant_color, alert.variant_size) ? ` — ${variantLabel(alert.variant_color, alert.variant_size)}` : ""}
                  <span className="mt-1 block text-gray-400">{alert.stock} ш үлдсэн</span>
                </span>
                <button
                  type="button"
                  onClick={() => onAcknowledge(alert.id)}
                  className="min-h-11 border border-white/30 px-3 text-xs"
                >
                  Харсан
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export function InventoryPanel({
  products,
  realtimeStatus,
  onEdit,
  onSaved,
}: {
  products: InventoryProduct[];
  realtimeStatus: "live" | "offline" | "connecting" | "unconfigured";
  onEdit: (product: InventoryProduct) => void;
  onSaved: (product: InventoryProduct) => void;
}) {
  const [message, setMessage] = useState("");

  const saveThreshold = async (product: InventoryProduct, value: string) => {
    const threshold = Number(value);
    if (!Number.isSafeInteger(threshold) || threshold < 0) {
      setMessage("Босго 0 буюу түүнээс их бүхэл тоо байна.");
      return;
    }
    const response = await adminFetch("/api/admin/products", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: product.id, low_stock_threshold: threshold }),
    });
    const result = await response.json();
    if (!response.ok) {
      setMessage(result.error || "Босго хадгалж чадсангүй.");
      return;
    }
    onSaved(result.product);
    setMessage("Босго хадгалагдлаа.");
  };

  return (
    <section className="mt-8 border border-white/20 p-4 sm:p-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs tracking-[0.2em] text-gray-500">НӨӨЦ</p>
          <h2 className="mt-2 text-xl font-bold">Үлдэгдэл</h2>
        </div>
        <p className="text-xs text-gray-500">
          {realtimeStatus === "live" ? "Өөрчлөлт шууд харагдана" : "Шууд холболт хүлээж байна"}
        </p>
      </div>
      <div className="mt-5 space-y-4">
        {products.length === 0 && <p className="text-sm text-gray-500">Бараа алга.</p>}
        {products.map((product) => {
          const variants = variantList(product);
          const units = sellableStock(product);
          const threshold = Number(product.low_stock_threshold ?? 2);
          const low = units <= threshold && product.availability !== "PREORDER";
          return (
            <article key={product.id} className="border border-white/15 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <h3 className="font-semibold">{product.name}</h3>
                  <p className="mt-1 text-xs tracking-wider text-gray-500">{product.category}</p>
                  <p className={`mt-2 text-sm ${product.listing_status === "sold_out" || low ? "text-amber-200" : "text-gray-300"}`}>
                    {product.listing_status === "sold_out" ? "Дууссан гэж тэмдэглэсэн. " : ""}
                    Нийт бэлэн: {units} ш
                  </p>
                </div>
                <button type="button" onClick={() => onEdit(product)} className="min-h-11 border border-white/30 px-4 text-sm">
                  Засах
                </button>
              </div>
              {variants.length > 0 && (
                <ul className="mt-3 space-y-1 text-sm text-gray-300">
                  {variants.map((variant, index) => (
                    <li key={`${variant.color}-${index}`}>
                      {variant.color}
                      {variant.availability === "PREORDER" ? " — урьдчилсан" : ""}
                      <span className="text-gray-500">
                        {": "}
                        {(variant.sizes ?? []).map((size) => `${size.size} ${size.stock}`).join(", ") || "размергүй"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <label className="mt-4 block text-sm text-gray-300">
                <span>Бага нөөцийн босго (ширхэг)</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  defaultValue={threshold}
                  key={`${product.id}-${threshold}`}
                  onBlur={(event) => {
                    if (event.target.value !== String(threshold)) {
                      void saveThreshold(product, event.target.value);
                    }
                  }}
                  className="mt-2 min-h-11 w-full border border-white/20 bg-black px-3 text-base sm:max-w-40"
                />
              </label>
            </article>
          );
        })}
      </div>
      {message && <p className="mt-4 text-sm text-amber-200" role="status">{message}</p>}
    </section>
  );
}

const emptyLine = { productId: "", color: "", size: "", quantity: "1" };

export function ManualOrderForm({
  products,
  onCreated,
}: {
  products: InventoryProduct[];
  onCreated: (order: AdminOrder) => void;
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [channel, setChannel] = useState<"INSTAGRAM" | "FACEBOOK" | "OTHER">("INSTAGRAM");
  const [paymentMethod, setPaymentMethod] = useState<"TRANSFER" | "CASH" | "QPAY" | "OTHER">("TRANSFER");
  const [markPaid, setMarkPaid] = useState(true);
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState([{ ...emptyLine }]);

  const submit = async () => {
    setMessage("");
    setSaving(true);
    try {
      const response = await adminFetch("/api/admin/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName,
          customerPhone,
          customerAddress,
          channel,
          paymentMethod,
          markPaid,
          notes,
          items: lines.map((line) => ({
            id: Number(line.productId),
            quantity: Number(line.quantity),
            ...(line.color ? { variantColor: line.color } : {}),
            ...(line.size ? { variantSize: line.size } : {}),
          })),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Захиалга үүсгэж чадсангүй.");
      onCreated(result.order);
      setCustomerName("");
      setCustomerPhone("");
      setCustomerAddress("");
      setNotes("");
      setLines([{ ...emptyLine }]);
      setOpen(false);
      setMessage("Захиалга бүртгэгдэж, үлдэгдэл хасагдлаа.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Захиалга үүсгэж чадсангүй.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="mt-8 border border-white/20 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs tracking-[0.2em] text-gray-500">INSTAGRAM / FACEBOOK</p>
          <h2 className="mt-2 text-xl font-bold">Гараар захиалга</h2>
        </div>
        <button type="button" onClick={() => setOpen((value) => !value)} className="min-h-11 border border-white px-4 text-sm">
          {open ? "Хаах" : "Шинэ захиалга"}
        </button>
      </div>
      {message && <p className="mt-4 text-sm text-amber-200" role="status">{message}</p>}
      {open && (
        <div className="mt-5 space-y-3">
          <input value={customerName} onChange={(event) => setCustomerName(event.target.value)} placeholder="Нэр" className="min-h-11 w-full border border-white/20 bg-black px-3 text-base" />
          <input value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} placeholder="Утас" className="min-h-11 w-full border border-white/20 bg-black px-3 text-base" />
          <input value={customerAddress} onChange={(event) => setCustomerAddress(event.target.value)} placeholder="Хаяг" className="min-h-11 w-full border border-white/20 bg-black px-3 text-base" />
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm text-gray-300">
              <span className="mb-2 block">Суваг</span>
              <select value={channel} onChange={(event) => setChannel(event.target.value as typeof channel)} className="min-h-11 w-full border border-white/20 bg-black px-3 text-base">
                <option value="INSTAGRAM">Instagram</option>
                <option value="FACEBOOK">Facebook</option>
                <option value="OTHER">Бусад</option>
              </select>
            </label>
            <label className="text-sm text-gray-300">
              <span className="mb-2 block">Төлбөр</span>
              <select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as typeof paymentMethod)} className="min-h-11 w-full border border-white/20 bg-black px-3 text-base">
                <option value="TRANSFER">Шилжүүлэг</option>
                <option value="CASH">Бэлэн</option>
                <option value="QPAY">QPay</option>
                <option value="OTHER">Бусад</option>
              </select>
            </label>
          </div>
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" checked={markPaid} onChange={(event) => setMarkPaid(event.target.checked)} />
            Төлбөр орсон (₮ MNT)
          </label>
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={2} placeholder="Тэмдэглэл" className="w-full border border-white/20 bg-black p-3 text-base" />
          {lines.map((line, index) => {
            const product = products.find((item) => String(item.id) === line.productId);
            const variants = product ? variantList(product) : [];
            const variant = variants.find((item) => item.color === line.color);
            return (
              <div key={index} className="grid gap-2 border border-white/10 p-3 sm:grid-cols-2">
                <select
                  value={line.productId}
                  onChange={(event) => {
                    const next = [...lines];
                    next[index] = { ...line, productId: event.target.value, color: "", size: "" };
                    setLines(next);
                  }}
                  className="min-h-11 border border-white/20 bg-black px-3 text-base sm:col-span-2"
                >
                  <option value="">Бараа сонгох</option>
                  {products.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} — {formatMnt(item.price)}
                    </option>
                  ))}
                </select>
                {variants.length > 0 && (
                  <>
                    <select
                      value={line.color}
                      onChange={(event) => {
                        const next = [...lines];
                        next[index] = { ...line, color: event.target.value, size: "" };
                        setLines(next);
                      }}
                      className="min-h-11 border border-white/20 bg-black px-3 text-base"
                    >
                      <option value="">Өнгө</option>
                      {variants.map((item) => (
                        <option key={item.color} value={item.color}>{item.color}</option>
                      ))}
                    </select>
                    <select
                      value={line.size}
                      onChange={(event) => {
                        const next = [...lines];
                        next[index] = { ...line, size: event.target.value };
                        setLines(next);
                      }}
                      className="min-h-11 border border-white/20 bg-black px-3 text-base"
                    >
                      <option value="">Размер</option>
                      {(variant?.sizes ?? []).map((item) => (
                        <option key={item.size} value={item.size}>
                          {item.size} ({item.stock} ш)
                        </option>
                      ))}
                    </select>
                  </>
                )}
                <input
                  type="number"
                  min="1"
                  max="99"
                  value={line.quantity}
                  onChange={(event) => {
                    const next = [...lines];
                    next[index] = { ...line, quantity: event.target.value };
                    setLines(next);
                  }}
                  className="min-h-11 border border-white/20 bg-black px-3 text-base"
                />
                <button
                  type="button"
                  onClick={() => setLines(lines.filter((_, lineIndex) => lineIndex !== index))}
                  className="min-h-11 text-sm text-red-300"
                >
                  Мөр хасах
                </button>
              </div>
            );
          })}
          <div className="flex flex-col gap-3 sm:flex-row">
            <button type="button" onClick={() => setLines([...lines, { ...emptyLine }])} className="min-h-11 border border-white/30 px-4 text-sm">
              Бараа нэмэх
            </button>
            <button type="button" disabled={saving} onClick={() => void submit()} className="min-h-11 border border-white px-4 text-sm disabled:opacity-50">
              {saving ? "Хадгалж байна..." : "Захиалга бүртгэх"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
