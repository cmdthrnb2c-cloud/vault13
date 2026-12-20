import { useState } from "react";

export async function compressPhoto(file: File) {
  if (!["image/jpeg", "image/png"].includes(file.type) || file.size < 300000)
    return file;
  try {
    const image = await createImageBitmap(file);
    try {
      const scale = Math.min(1, 2048 / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext("2d");
      if (!context) return file;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/webp", 0.88),
      );
      if (blob?.type === "image/webp" && blob.size < file.size)
        return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".webp", {
          type: blob.type,
        });
    } finally {
      image.close();
    }
  } catch {
    /* Keep the original if decoding is unsupported. */
  }
  return file;
}

type Order = {
  payment_status?: string;
  order_status?: string;
  total: string | number;
  items: {
    id?: number;
    product_id?: number;
    name?: string;
    quantity?: number;
  }[];
};
type Cost = { product_id: number; unit_cost: number };
const money = (amount: number) => amount.toLocaleString("en-US") + "₮";

export function sales(orders: Order[], costs: Cost[]) {
  const units = new Map(
    costs.map((c) => [Number(c.product_id), Number(c.unit_cost)]),
  );
  const totals = new Map<string, { name: string; count: number }>();
  let revenue = 0,
    cost = 0,
    missing = 0,
    count = 0;
  for (const order of orders) {
    if (
      order.payment_status !== "PAID" ||
      ["Цуцлагдсан", "CANCELLED", "CANCELED"].includes(order.order_status ?? "")
    )
      continue;
    revenue += Number(order.total);
    count++;
    if (!order.items?.length) missing++;
    for (const item of order.items ?? []) {
      const id = Number(item.product_id ?? item.id);
      const key = String(id || item.name);
      const qty = Number(item.quantity ?? 1);
      const unit = units.get(id);
      if (unit === undefined) missing++;
      else cost += unit * qty;
      totals.set(key, {
        name: item.name || key,
        count: (totals.get(key)?.count ?? 0) + qty,
      });
    }
  }
  return {
    revenue,
    count,
    missing,
    profit: missing ? null : revenue - cost,
    best: [...totals.values()].sort((a, b) => b.count - a.count).slice(0, 5),
  };
}

export function SalesPanel({
  orders,
  products,
  initial,
}: {
  orders: Order[];
  products: { id: number; name: string }[];
  initial: Cost[];
}) {
  const [changes, setChanges] = useState<Record<number, number>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const costs = [
    ...initial,
    ...Object.entries(changes).map(([id, unit_cost]) => ({
      product_id: Number(id),
      unit_cost,
    })),
  ];
  const summary = sales(orders, costs);
  return (
    <section className="mt-6 border border-white/20 p-5">
      <h2 className="text-xl font-bold">Борлуулалт</h2>
      <p className="my-3 text-sm text-white/60">
        Шүүлтэд таарсан, төлбөр баталгаажсан захиалга. Цуцлагдсан захиалгыг
        хассан.
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        {["Захиалга", "Орлого", "Тооцоолсон нийт ашиг"].map((label, i) => (
          <div className="rounded-xl bg-white/5 p-4" key={label}>
            {label}
            <p className="mt-1 text-xl text-[#d7bd8d]">
              {
                [
                  summary.count,
                  money(summary.revenue),
                  summary.profit == null ? "—" : money(summary.profit),
                ][i]
              }
            </p>
          </div>
        ))}
      </div>
      <p className="my-3 text-xs text-white/60">
        Орлогоос өнөөгийн өртгийг хассан дүн. Бусад зардал ороогүй. Өртөг дутуу
        мөр {summary.missing}
      </p>
      {summary.best.map((item) => (
        <p
          key={item.name}
          className="flex justify-between gap-2 border-t border-white/10 py-2"
        >
          {item.name}
          <span className="shrink-0">{item.count} ш</span>
        </p>
      ))}
      <details className="mt-3">
        <summary className="cursor-pointer text-[#d7bd8d]">
          Нэгж өртөг засах (₮)
        </summary>
        <p role="status">{message}</p>
        <div className="max-h-72 overflow-auto">
          {products.map((p) => (
            <form
              key={p.id}
              className="flex flex-wrap items-center gap-2 py-2"
              onSubmit={async (e) => {
                e.preventDefault();
                const unit_cost = Number(
                  new FormData(e.currentTarget).get("cost"),
                );
                setBusy(true);
                try {
                  const r = await fetch("/api/admin/costs", {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ product_id: p.id, unit_cost }),
                  });
                  if (!r.ok) throw Error();
                  setChanges((prev) => ({ ...prev, [p.id]: unit_cost }));
                  setMessage(p.name + " · Хадгаллаа");
                } catch {
                  setMessage("Өртөг хадгалж чадсангүй.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              <span className="grow basis-1/2">{p.name}</span>
              <input
                name="cost"
                aria-label={p.name + " өртөг"}
                className="w-28 bg-black p-2"
                type="number" inputMode="numeric" pattern="[0-9]*"
                required
                min="0"
                defaultValue={
                  changes[p.id] ??
                  initial.find((c) => c.product_id === p.id)?.unit_cost
                }
              />
              <button disabled={busy} className="text-sm underline">
                Хадгалах
              </button>
            </form>
          ))}
        </div>
      </details>
    </section>
  );
}
