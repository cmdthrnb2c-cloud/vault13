"use client";
import Link from "next/link";
import { BrandLogo } from "./BrandLogo";
import { useState, useEffect, useRef } from "react";
import { getBrowserSupabase } from "@/lib/supabase-browser";
type Product = {
  id?: number;
  name: string;
  category: string;
  price: string | number;
  stock: number;
  image: string;
  availability?: string;
  store?: string;
  description?: string | null;
};

const isPreorderProduct = (product: Product) =>
  ["PREORDER", "ЗАХИАЛГААР"].includes(String(product.availability ?? "").trim().toUpperCase());

const availabilityLabel = (product: Product) =>
  isPreorderProduct(product) ? "Захиалгаар" : product.stock > 0 ? "Бэлэн" : "Дууссан";

const canPurchase = (product: Product) => isPreorderProduct(product) || product.stock > 0;

const formatPrice = (value: string | number) => {
  const raw = String(value ?? "").trim();
  if (!raw) return "Үнэ тодорхойгүй";
  if (/[₮$€¥]/.test(raw)) return raw;
  const amount = Number(raw.replace(/[^0-9.]/g, ""));
  return Number.isFinite(amount) && amount > 0
    ? `${Math.round(amount).toLocaleString("en-US")}₮`
    : raw;
};

const isWatchProduct = (product: Product) => {
  const store = String(product.store ?? "").trim().toLowerCase();
  const category = String(product.category ?? "").trim().toUpperCase();
  if (store) return ["watch", "watches"].includes(store);
  return ["WATCH", "WATCHES", "ЦАГ"].includes(category);
};

type QPayUrl = {
  name: string;
  link: string;
};const initialProducts = [
  {
    name: "ROLEX GMT-MASTER II PEPSI",
    category: "WATCHES",
    price: "250,000₮",
    image:
       "/products/ROLEX-GMT-PEPSI.jpg",
      stock: 5,
  },
  {
    name: "ROLEX SUBMARINER",
    category: "WATCHES",
    price: "250,000₮",
    stock: 5,
    image: "/products/SUBMARINER.PNG",
  },  {
    name: "TISSOT PRX POWERMATIC 80 LIGHT BLUE",
    category: "WATCHES",
    price: "350,000₮",
    stock: 5,
    image: "/products/TISSOT-PRX-LIGHTBLUE.jpg",
  },
  {
    name: "TISSOT PRX POWERMATIC 80 BLACK",
    category: "WATCHES",
    price: "350,000₮",
    stock: 5,
    image: "/products/TISSOT-PRX-BLACK.jpg",
  },
  {
    name: "TISSOT PRX POWERMATIC 80 BLUE",
    category: "WATCHES",
    price: "350,000₮",
    stock: 5,
    image: "/products/TISSOT-PRX-BLUE.jpg",
  },
  {
    name: "OMEGA SEAMASTER",
    category: "WATCHES",
    price: "3,000,000₮",
    stock: 5,
    image: "/products/OMEGA-SEAMASTER.jpg",
  },
  {
    name: "ROLEX DATEJUST",
    category: "WATCHES",
    price: "250,000₮",
    stock: 5,
    image: "/products/ROLEX-DATEJUST.jpg",
  },
  {
    name: "ROLEX YACHT-MASTER ROSE GOLD",
    category: "WATCHES",
    price: "250,000₮",
    stock: 5,
    image: "/products/YACHT-MASTER.PNG",
  },
];
export default function Home() {
const [products, setProducts] = useState<Product[]>(initialProducts);
const [storefrontMedia, setStorefrontMedia] = useState<Record<string, string>>({});
 useEffect(() => {
  const fetchProducts = async () => {
    const supabase = getBrowserSupabase();
    if (!supabase) return;
    const { data, error } = await supabase
      .from("products")
      .select("*")
      .order("id", { ascending: true });

    if (error) {
      console.error("Products load error:", error);
      return;
    }

    if (data) {
    setProducts(data);
    }
  };

  fetchProducts();
  fetch("/api/storefront-media", { cache: "no-store" })
    .then((response) => response.json())
    .then((result) => setStorefrontMedia(result.media ?? {}))
    .catch((error) => console.error("Storefront media load error:", error));
}, []);
const [selectedCategory, setSelectedCategory] = useState("ALL");
const [cart, setCart] = useState(0);
const [cartItems, setCartItems] = useState<Product[]>(() => {
  if (typeof window === "undefined") return [];
  const saved = localStorage.getItem("vault13-cart");
  return saved ? JSON.parse(saved) : [];
});
 const [paymentMethod, setPaymentMethod] = useState("");
const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
const [cartOpen, setCartOpen] = useState(false);
const [checkoutOpen, setCheckoutOpen] = useState(false);
const [customerName, setCustomerName] = useState("");
const [checkoutStep, setCheckoutStep] = useState(1);
const [customerPhone, setCustomerPhone] = useState("");
const [customerAddress, setCustomerAddress] = useState("");
const [qpayUrls, setQpayUrls] = useState<QPayUrl[]>([]);
const [qpayInvoiceId, setQpayInvoiceId] = useState("");
const [isCreatingQpayInvoice, setIsCreatingQpayInvoice] = useState(false);
const qpayInvoiceRequestInFlight = useRef(false);
const [popularIds, setPopularIds] = useState<number[]>([]);
useEffect(() => {
  fetch("/api/popular-products", { cache: "no-store" })
    .then((response) => response.json())
    .then((result) => {
      const ranked = Array.isArray(result.ranked) ? result.ranked : [];
      setPopularIds(ranked.map((item: { id?: number }) => Number(item.id)).filter((id: number) => Number.isSafeInteger(id)));
    })
    .catch((error) => console.error("Popular products load error:", error));
}, []);
useEffect(() => {
  if (typeof window === "undefined" || products.length === 0) return;
  const id = new URLSearchParams(window.location.search).get("product");
  if (!id) return;
  const found = products.find((product) => String(product.id) === id);
  if (!found) return;
  const openProduct = window.setTimeout(() => setSelectedProduct(found), 0);
  return () => window.clearTimeout(openProduct);
}, [products]);
const popularProducts = popularIds
  .map((id) => products.find((product) => Number(product.id) === id))
  .filter((product): product is Product => Boolean(product))
  .slice(0, 4);
const newestProducts = [...products]
  .filter((product) => Number.isSafeInteger(Number(product.id)))
  .sort((a, b) => Number(b.id) - Number(a.id))
  .slice(0, 4);
return (
  <main className="vault-home min-h-screen overflow-x-hidden bg-[#0c0b0b] text-[#f3eee6] selection:bg-[#641a26] selection:text-white">
    <div className="vault-spark-bar border-b border-[#c4a484]/15 bg-[#161112] px-4 py-2 text-center text-[9px] font-medium tracking-[0.22em] text-[#d8c7b2] sm:text-[10px]">
      УЛААНБААТАР · СОНГОГДСОН ЗҮЙЛС · ХҮРГЭЛТТЭЙ
    </div>

    <nav className="sticky top-0 z-40 border-b border-white/10 bg-[#0c0b0b]/92 backdrop-blur-xl">
      <div className="mx-auto flex h-[68px] max-w-[1440px] items-center justify-between px-4 sm:h-[76px] sm:px-9 lg:px-14">
        <Link href="/" aria-label="VAULT 13 home" className="inline-flex items-center">
          <BrandLogo />
        </Link>
        <div className="hidden items-center gap-8 text-[9px] font-medium tracking-[0.2em] text-white/60 md:flex">
          <a href="/watches" className="transition hover:text-[#d8c5aa]">WATCHES</a>
          <a href="/culture" className="transition hover:text-[#d8c5aa]">CULTURE</a>
          <a href="#popular" className="transition hover:text-[#d8c5aa]">ЭРЭЛТТЭЙ</a>
          <a href="#faq" className="transition hover:text-[#d8c5aa]">FAQ</a>
          <a href="#contact" className="transition hover:text-[#d8c5aa]">ХОЛБОО</a>
        </div>
        <div className="flex items-center gap-2">
          <a href="#contact" className="hidden border border-[#c4a484]/35 px-3 py-2 text-[9px] tracking-[0.16em] text-[#e4d3bf] sm:inline-flex">DM</a>
          <button
            onClick={() => setCartOpen(true)}
            className="border border-white/25 px-4 py-2.5 text-[9px] tracking-[0.18em] transition hover:border-[#b99a79] hover:bg-[#b99a79] hover:text-black"
          >
            САГС <span className="ml-1 text-[#c9a585]">({cart})</span>
          </button>
        </div>
      </div>
      <div className="flex gap-5 overflow-x-auto border-t border-white/[0.06] px-4 py-3 text-[9px] tracking-[0.16em] text-white/55 md:hidden">
        <a href="/watches" className="shrink-0">WATCHES</a>
        <a href="/culture" className="shrink-0">CULTURE</a>
        <a href="#popular" className="shrink-0">ЭРЭЛТТЭЙ</a>
        <a href="#new" className="shrink-0">ШИНЭ</a>
        <a href="#faq" className="shrink-0">FAQ</a>
        <a href="#contact" className="shrink-0">ХОЛБОО</a>
      </div>
    </nav>

    <section className="relative isolate overflow-hidden border-b border-white/10 bg-[#100d0d]">
      <div className="absolute inset-0 -z-20 bg-[radial-gradient(ellipse_at_80%_20%,rgba(110,36,48,0.42),transparent_42%),linear-gradient(160deg,#100d0d,#0c0b0b_70%)]" />
      <div className="vault-spark pointer-events-none absolute inset-0 -z-10" aria-hidden="true" />
      <div className="mx-auto grid max-w-[1440px] gap-8 px-4 py-10 sm:px-9 sm:py-16 lg:grid-cols-[1.05fr_0.95fr] lg:items-end lg:px-14 lg:py-20">
        <div>
          <p className="mb-5 flex items-center gap-3 text-[9px] font-medium tracking-[0.3em] text-[#c7a58d]">
            <span className="h-px w-8 bg-[#8e2a38]" /> VAULT 13 · ULAANBAATAR
          </p>
          <h1 className="font-serif text-[clamp(2.6rem,12vw,6.4rem)] leading-[0.9] tracking-[-0.04em]">
            Сонгодог
            <br />
            <span className="italic text-[#d2bba6]">сонголт.</span>
          </h1>
          <p className="mt-5 max-w-md text-[13px] leading-7 text-white/62 sm:text-sm">
            Цаг, хувцас, хөгжмийн соёлыг нэг дороос. Ангиллаа сонгоод барааныхаа үнэ, төлөвийг шууд харна уу.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <a href="/culture" className="inline-flex min-h-12 items-center bg-[#6e2430] px-5 text-[10px] font-semibold tracking-[0.16em] text-[#f6efe6]">CULTURE ↗</a>
            <a href="/watches" className="inline-flex min-h-12 items-center border border-[#c4a484]/45 px-5 text-[10px] font-semibold tracking-[0.16em] text-[#eadccb]">WATCHES ↗</a>
          </div>
        </div>
        <div id="collection" className="grid grid-cols-2 gap-3">
          <Link href="/watches" className="group relative flex min-h-[148px] flex-col justify-end overflow-hidden border border-white/10 bg-[#141210] p-4 sm:min-h-[210px] sm:p-5">
            <div className="absolute inset-0 bg-cover bg-center opacity-45 transition duration-700 group-hover:scale-[1.03]" style={{ backgroundImage: 'url("/products/hero-watch.jpg")' }} />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0c0b0b] via-[#0c0b0b]/35 to-transparent" />
            <div className="relative">
              <p className="text-[8px] tracking-[0.2em] text-[#d1b792]">01</p>
              <h2 className="mt-1 font-serif text-2xl sm:text-3xl">Watches</h2>
            </div>
          </Link>
          <Link href="/culture" className="group relative flex min-h-[148px] flex-col justify-end overflow-hidden border border-white/10 bg-[#171011] p-4 sm:min-h-[210px] sm:p-5">
            {storefrontMedia.culture_hero && <div className="absolute inset-0 bg-cover bg-center opacity-40" style={{ backgroundImage: `url("${storefrontMedia.culture_hero}")` }} />}
            <div className="absolute inset-0 bg-gradient-to-t from-[#0c0b0b] via-[#160f11]/50 to-transparent" />
            <div className="relative">
              <p className="text-[8px] tracking-[0.2em] text-[#c7928f]">02</p>
              <h2 className="mt-1 font-serif text-2xl sm:text-3xl">Culture</h2>
            </div>
          </Link>
          {[
            ["Хувцас", "/culture?category=CLOTHING", "03"],
            ["Гутал", "/culture?category=FOOTWEAR", "04"],
            ["Band merch", "/culture?category=MUSIC_MERCH", "05"],
            ["Vinyl", "/culture?category=MUSIC_VINYL", "06"],
          ].map(([label, href, index]) => (
            <Link key={href} href={href} className="flex min-h-[84px] flex-col justify-between border border-[#c4a484]/18 bg-[#141112] p-4 transition hover:border-[#c4a484]/50">
              <span className="text-[8px] tracking-[0.2em] text-[#c4a484]/80">{index}</span>
              <span className="font-serif text-xl text-[#f3eee6]">{label}</span>
            </Link>
          ))}
        </div>
      </div>
    </section>

    <section id="popular" className="border-b border-white/10 bg-[#0c0b0b]">
      <div className="mx-auto max-w-[1440px] px-4 py-12 sm:px-9 sm:py-16 lg:px-14">
        <div className="mb-7">
          <p className="mb-2 text-[9px] tracking-[0.26em] text-[#c4a484]">ЗАХИАЛГЫН ТООГООР</p>
          <h2 className="font-serif text-3xl sm:text-5xl">Эрэлттэй</h2>
        </div>
        {popularProducts.length === 0 ? (
          <p className="text-sm text-white/45">Захиалгын эрэмбэ одоогоор алга.</p>
        ) : (
          <div className="grid grid-cols-2 gap-x-3 gap-y-8 lg:grid-cols-4 lg:gap-x-5">
            {popularProducts.map((product) => (
              <article key={`popular-${product.id}`} className="min-w-0">
                <button type="button" onClick={() => setSelectedProduct(product)} className="relative block aspect-[4/5] w-full overflow-hidden border border-white/[0.08] bg-[#141212] text-left">
                  <img src={product.image} alt={product.name} className="h-full w-full object-cover" />
                </button>
                <div className="pt-3">
                  <h3 className="line-clamp-2 text-[11px] leading-5 tracking-[0.04em] text-[#efe7dc] sm:text-sm">{product.name}</h3>
                  <p className="mt-1 text-[12px] text-[#e4d2bf]">{formatPrice(product.price)}</p>
                  <p className="mt-1 text-[9px] tracking-[0.14em] text-white/45">{availabilityLabel(product)}</p>
                  <a href={product.id ? `/?product=${product.id}` : "#shop"} onClick={(event) => { event.preventDefault(); setSelectedProduct(product); }} className="mt-3 inline-flex text-[9px] tracking-[0.16em] text-[#d7c0a8]">ДЭЛГЭРЭНГҮЙ</a>
                </div>
                {canPurchase(product) ? (
                  <button onClick={() => { setCart((prev) => prev + 1); setCartItems((prev) => [...prev, product]); }} className="mt-3 w-full border border-white/20 py-3 text-[8px] tracking-[0.16em] text-white/75">САГСАНД НЭМЭХ</button>
                ) : (
                  <button disabled className="mt-3 w-full border border-white/10 py-3 text-[8px] tracking-[0.16em] text-white/30">ДУУССАН</button>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </section>

    <section id="new" className="border-b border-white/10 bg-[#100e0e]">
      <div className="mx-auto max-w-[1440px] px-4 py-12 sm:px-9 sm:py-16 lg:px-14">
        <div className="mb-7">
          <p className="mb-2 text-[9px] tracking-[0.26em] text-[#c4a484]">СҮҮЛД НЭМЭГДСЭН</p>
          <h2 className="font-serif text-3xl sm:text-5xl">Шинэ бараа</h2>
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-8 lg:grid-cols-4 lg:gap-x-5">
          {newestProducts.map((product) => (
            <article key={`new-${product.id}`} className="min-w-0">
              <button type="button" onClick={() => setSelectedProduct(product)} className="relative block aspect-[4/5] w-full overflow-hidden border border-white/[0.08] bg-[#141212] text-left">
                <img src={product.image} alt={product.name} className="h-full w-full object-cover" />
              </button>
              <div className="pt-3">
                <h3 className="line-clamp-2 text-[11px] leading-5 tracking-[0.04em] text-[#efe7dc] sm:text-sm">{product.name}</h3>
                <p className="mt-1 text-[12px] text-[#e4d2bf]">{formatPrice(product.price)}</p>
                <p className="mt-1 text-[9px] tracking-[0.14em] text-white/45">{availabilityLabel(product)}</p>
                <a href={product.id ? `/?product=${product.id}` : "#shop"} onClick={(event) => { event.preventDefault(); setSelectedProduct(product); }} className="mt-3 inline-flex text-[9px] tracking-[0.16em] text-[#d7c0a8]">ДЭЛГЭРЭНГҮЙ</a>
              </div>
              {canPurchase(product) ? (
                <button onClick={() => { setCart((prev) => prev + 1); setCartItems((prev) => [...prev, product]); }} className="mt-3 w-full border border-white/20 py-3 text-[8px] tracking-[0.16em] text-white/75">САГСАНД НЭМЭХ</button>
              ) : (
                <button disabled className="mt-3 w-full border border-white/10 py-3 text-[8px] tracking-[0.16em] text-white/30">ДУУССАН</button>
              )}
            </article>
          ))}
        </div>
      </div>
    </section>

    <section id="shop" className="border-b border-white/10 bg-[#0c0b0b]">
      <div className="mx-auto max-w-[1440px] px-4 py-12 sm:px-9 sm:py-16 lg:px-14">
        <div className="mb-6 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="mb-2 text-[9px] tracking-[0.26em] text-[#c4a484]">БҮХ БАРАА</p>
            <h2 className="font-serif text-3xl sm:text-5xl">Цуглуулга</h2>
          </div>
          <div className="flex gap-4 overflow-x-auto pb-1 text-[9px] tracking-[0.14em] text-white/45">
            {[["ALL", "БҮГД"], ["WATCHES", "ЦАГ"], ["CLOTHING", "ХУВЦАС"], ["FOOTWEAR", "ГУТАЛ"], ["MUSIC_MERCH", "BAND MERCH"], ["MUSIC_VINYL", "VINYL"], ["FILM_CINEMA", "FILM"], ["ACCESSORIES", "АКСЕССУАР"]].map(([value, label]) => (
              <button key={value} onClick={() => setSelectedCategory(value)} className={`shrink-0 border-b pb-2 ${selectedCategory === value ? "border-[#c89f88] text-[#e8d8c7]" : "border-transparent"}`}>{label}</button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-8 lg:grid-cols-4 lg:gap-x-5">
          {products.filter((product) => selectedCategory === "ALL" || String(product.category).toUpperCase() === selectedCategory || (selectedCategory === "WATCHES" && isWatchProduct(product))).map((product, index) => (
            <article key={`${product.id ?? product.name}-${index}`} className="min-w-0">
              <button type="button" onClick={() => setSelectedProduct(product)} className="relative block aspect-[4/5] w-full overflow-hidden border border-white/[0.08] bg-[#141212] text-left">
                <img src={product.image} alt={product.name} className="h-full w-full object-cover" />
              </button>
              <div className="pt-3">
                <h3 className="line-clamp-2 text-[11px] leading-5 text-[#efe7dc] sm:text-sm">{product.name}</h3>
                <p className="mt-1 text-[12px] text-[#e4d2bf]">{formatPrice(product.price)}</p>
                <p className="mt-1 text-[9px] tracking-[0.14em] text-white/45">{availabilityLabel(product)}</p>
                <button type="button" onClick={() => setSelectedProduct(product)} className="mt-3 text-[9px] tracking-[0.16em] text-[#d7c0a8]">ДЭЛГЭРЭНГҮЙ</button>
              </div>
              {canPurchase(product) ? (
                <button onClick={() => { setCart((prev) => prev + 1); setCartItems((prev) => [...prev, product]); }} className="mt-3 w-full border border-white/20 py-3 text-[8px] tracking-[0.16em] text-white/75">САГСАНД НЭМЭХ</button>
              ) : (
                <button disabled className="mt-3 w-full border border-white/10 py-3 text-[8px] tracking-[0.16em] text-white/30">ДУУССАН</button>
              )}
            </article>
          ))}
        </div>
      </div>
    </section>

    <section id="delivery" className="border-b border-white/10 bg-[#120e0f]">
      <div className="mx-auto grid max-w-[1440px] gap-8 px-4 py-12 sm:px-9 sm:py-16 md:grid-cols-2 lg:px-14">
        <div>
          <p className="mb-2 text-[9px] tracking-[0.26em] text-[#c4a484]">ХҮРГЭЛТ</p>
          <h2 className="font-serif text-3xl sm:text-4xl">Хүргэлт ба төлбөр</h2>
          <p className="mt-5 text-sm leading-7 text-white/65">Улаанбаатар хот дотор хүргэлт үнэгүй, захиалсан өдөртөө очно.</p>
          <p className="mt-3 text-sm leading-7 text-white/65">Хөдөө орон нутаг руу унаанд тавьж явуулна. Унааны төлбөрийг харилцагч төлнө.</p>
        </div>
        <div className="border border-[#c4a484]/20 bg-[#0c0b0b] p-5 sm:p-7">
          <p className="text-[9px] tracking-[0.22em] text-[#c4a484]">ТӨЛБӨР</p>
          <p className="mt-4 text-sm leading-7 text-white/70">Вэбсайтаар захиалахад төлбөрөө одоогийн QPay урсгалаар төлнө.</p>
          <p className="mt-3 text-sm leading-7 text-white/70">Урьдчилсан захиалга: 100% урьдчилгаа төлбөртэй. Захиалга баталгаажсан өдрөөс хойш 6–9 хоногт ирнэ.</p>
        </div>
      </div>
    </section>

    <section id="faq" className="border-b border-white/10 bg-[#0c0b0b]">
      <div className="mx-auto max-w-[1440px] px-4 py-12 sm:px-9 sm:py-16 lg:px-14">
        <p className="mb-2 text-[9px] tracking-[0.26em] text-[#c4a484]">ТУСЛАМЖ</p>
        <h2 className="font-serif text-3xl sm:text-5xl">Түгээмэл асуулт</h2>
        <div className="mt-8 divide-y divide-white/10 border-y border-white/10">
          {[
            ["Хүргэлт хэд вэ?", "Улаанбаатар хот дотор хүргэлт үнэгүй, захиалсан өдөртөө очно."],
            ["Хөдөө хүргэх үү?", "Хөдөө орон нутаг руу унаанд тавьж явуулна. Унааны төлбөрийг харилцагч төлнө."],
            ["Вэбээр яаж төлөх вэ?", "Захиалгын хэсэгт нэр, утас, хүргэлтийн хаягаа үлдээгээд QPay-ээр төлнө."],
            ["Урьдчилсан захиалга хэзээ ирэх вэ?", "100% урьдчилгаа төлбөртэй. Захиалга баталгаажсан өдрөөс хойш 6–9 хоногт ирнэ."],
            ["Биет дэлгүүр байгаа юу?", "Одоогоор биет дэлгүүргүй. 5-р сургуулийн замын урд ирж үзэж болно. Ирэхээсээ өмнө 97078707 дугаарт холбогдоорой."],
          ].map(([question, answer]) => (
            <details key={question} className="group py-4">
              <summary className="cursor-pointer list-none font-serif text-lg text-[#f3eee6]">{question}</summary>
              <p className="mt-3 max-w-2xl text-sm leading-7 text-white/60">{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>

    <footer id="contact" className="px-4 py-12 sm:px-9 sm:py-16 lg:px-14">
      <div className="mx-auto grid max-w-[1440px] gap-8 md:grid-cols-[1.1fr_0.9fr] md:items-end">
        <div>
          <Link href="/" className="font-serif text-2xl tracking-[0.16em]">VAULT<span className="text-[#8e2a38]">13</span></Link>
          <p className="mt-4 text-sm text-white/55">Улаанбаатар, Монгол</p>
          <a href="tel:97078707" className="mt-2 inline-block font-serif text-3xl text-[#f3eee6]">9707 8707</a>
        </div>
        <div className="flex flex-col items-start gap-3 md:items-end">
          <a href="https://ig.me/m/vault__13_watches" className="inline-flex min-h-12 items-center bg-[#6e2430] px-5 text-[10px] font-semibold tracking-[0.16em] text-white">WATCHES DM ↗</a>
          <a href="https://ig.me/m/vault_13_culture" className="inline-flex min-h-12 items-center border border-[#c4a484]/40 px-5 text-[10px] tracking-[0.16em] text-[#eadccb]">CULTURE DM ↗</a>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-[9px] tracking-[0.14em] text-white/50">
            <a href="/watches">WATCHES</a>
            <a href="/culture">CULTURE</a>
            <a href="https://www.instagram.com/vault__13_watches/">WATCHES INSTAGRAM ↗</a>
            <a href="https://www.instagram.com/vault_13_culture/">CULTURE INSTAGRAM ↗</a>
          </div>
        </div>
      </div>
      <div className="mx-auto mt-9 max-w-[1440px] border-t border-white/10 pt-5 text-[8px] tracking-[0.14em] text-white/30">© 2026 VAULT 13 · ALL RIGHTS RESERVED</div>
    </footer>
  {selectedProduct && (
  <div
    className="fixed inset-0 z-[100] flex items-end justify-center bg-black/80 p-0 sm:items-center sm:p-4"
    onClick={() => setSelectedProduct(null)}
  >
    <div
      className="max-h-[92vh] w-full max-w-lg overflow-y-auto border border-[#c4a484]/25 bg-[#100e0e] p-5 text-[#f3eee6] sm:p-6"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        onClick={() => setSelectedProduct(null)}
        className="float-right text-2xl"
      >
        ×
      </button>

      <img
        src={selectedProduct.image}
        alt={selectedProduct.name}
        className="w-full aspect-square object-cover mt-4"
      />

      <p className="text-xs tracking-widest text-gray-500 mt-6">
        {selectedProduct.category}
      </p>

      <h2 className="text-2xl font-bold mt-2">
  {selectedProduct.name}
</h2>
      <p className="text-xl mt-4">
        {formatPrice(selectedProduct.price)}
      </p>
      <p className="mt-3 text-xs tracking-[0.16em] text-[#d7c0a8]">{availabilityLabel(selectedProduct)}</p>
      {selectedProduct.description?.trim() ? (
        <p className="mt-6 whitespace-pre-line text-sm leading-7 text-gray-400">{selectedProduct.description}</p>
      ) : null}
      {isPreorderProduct(selectedProduct) ? (
        <p className="mt-4 text-sm leading-7 text-gray-400">100% урьдчилгаа төлбөртэй. Захиалга баталгаажсан өдрөөс хойш 6–9 хоногт ирнэ.</p>
      ) : null}

      <button
        disabled={!canPurchase(selectedProduct)}
onClick={() => {
  if (!selectedProduct || !canPurchase(selectedProduct)) return;
  setCart((prev) => prev + 1);
  setCartItems((prev) => [...prev, selectedProduct]);
  setSelectedProduct(null);
  setCheckoutOpen(true);
}}
        className="w-full bg-[#efe6da] text-[#161211] mt-6 py-4 font-bold disabled:opacity-40"
      >
        {canPurchase(selectedProduct) ? "ХУДАЛДАН АВАХ" : "ДУУССАН"}
      </button>
    </div>
  </div>
)}
{cartOpen && (

  <div
    className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center p-4"
    onClick={() => setCartOpen(false)}
  >
    <div
      className="w-full max-w-md bg-zinc-950 border border-white/20 p-6"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        onClick={() => setCartOpen(false)}
        className="float-right text-2xl"
      >
        ×
      </button>

      <p className="text-xs tracking-widest text-gray-500 mt-4">
        ТАНЫ САГС
      </p>

      <h2 className="text-2xl font-bold mt-2">
        САГС
      </h2>

      <div className="border-t border-white/20 mt-6 pt-6">
  {cartItems.length === 0 ? (
    <p className="text-gray-400">Таны сагс хоосон байна.</p>
  ) : (
    <div className="space-y-4">
      {cartItems.map((item, index) => (
        <div key={index} className="flex gap-4 border-b border-white/10 pb-4">
          <img
            src={item.image}
            alt={item.name}
            className="w-20 h-20 object-cover"
          />

          <div>
            <p className="font-semibold">{item.name}</p>
            <p className="text-gray-400 mt-1">{item.price}</p>
          </div>
        </div>
      ))}
    </div>
  )}
</div>
<div className="border-t border-white/10 pt-4 mt-4">
  <div className="flex justify-between font-bold">
    <span>НИЙТ</span>
 <span>
  {cartItems.reduce((total, item) => {
  const price = parseInt(String(item.price).replace(/\D/g, ""), 10);
  return total + price;
}, 0).toLocaleString()}₮
    </span>
  </div>
</div>
      <button
        onClick={() => {
          setCartOpen(false);
          setCheckoutOpen(true);
        }}
        className="w-full bg-white text-black mt-6 py-4 font-bold"
      >
        ТӨЛБӨР ТӨЛӨХ
      </button>
    </div>
  </div>
)}{checkoutOpen && (
  <div
    className="fixed inset-0 z-[110] bg-black/80 flex items-center justify-center p-4"
    onClick={() => setCheckoutOpen(false)}
  >
    <div
      className="w-full max-w-md bg-zinc-950 border border-white/20 p-6"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        onClick={() => setCheckoutOpen(false)}
        className="float-right text-2xl"
      >
        ×
      </button>

      <p className="text-xs tracking-widest text-gray-500 mt-4">
        CHECKOUT
      </p>

      <h2 className="text-2xl font-bold mt-2">
        ЗАХИАЛГА
      </h2>

 {checkoutStep === 1 ? (
  <div className="space-y-3 mt-6">
    <input
      type="text"
      placeholder="Нэр"
      value={customerName}
      onChange={(e) => setCustomerName(e.target.value)}
      className="w-full bg-transparent border border-white/20 p-4"
    />
    <input
      type="tel"
      placeholder="Утасны дугаар"
      value={customerPhone}
      onChange={(e) => setCustomerPhone(e.target.value)}
      className="w-full bg-transparent border border-white/20 p-4"
    />
    <input
      type="text"
      placeholder="Хүргэлтийн хаяг"
      value={customerAddress}
      onChange={(e) => setCustomerAddress(e.target.value)}
      className="w-full bg-transparent border border-white/20 p-4"
    />
    <button
      onClick={() => {
        if (
          !customerName.trim() ||
          !customerPhone.trim() ||
          !customerAddress.trim()
        ) {
          alert("Нэр, утас, хүргэлтийн хаягаа бүрэн бөглөнө үү.");
          return;
        }
        setCheckoutStep(2);
      }}
      className="w-full bg-white text-black mt-4 py-4 font-bold"
    >
      ҮРГЭЛЖЛҮҮЛЭХ
    </button>
  </div>
) : (


    <div className="min-h-0 flex-1 overflow-y-auto space-y-3">
  <p className="text-sm text-gray-400 mt-6">
    Төлбөрийн хэлбэр
  </p>
   
<button
  type="button"
  disabled={isCreatingQpayInvoice}
  aria-busy={isCreatingQpayInvoice}
  onClick={async () => {
    if (qpayInvoiceRequestInFlight.current) return;

    const total = cartItems.reduce((sum, item) => {
      return sum + Number(String(item.price).replace(/[^\d]/g, ""));
    }, 0);

    if (total <= 0) {
      alert("Сагсны төлбөрийн дүн 0 байна.");
      return;
    }

    qpayInvoiceRequestInFlight.current = true;
    setIsCreatingQpayInvoice(true);
    setQpayUrls([]);
    setQpayInvoiceId("");
    const requestStartedAt = performance.now();

    try {
      const response = await fetch("/api/qpay/invoice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: total,
          orderId: `ORDER-${Date.now()}`,
        }),
      });

      const data = await response.json();
      console.info(
        `QPay invoice API response time: ${Math.round(performance.now() - requestStartedAt)} ms`
      );

      if (!response.ok) {
        alert(data.error || "QPay нэхэмжлэл үүссэнгүй");
        return;
      }

      setPaymentMethod("QPAY");
      setQpayUrls(data.urls || []);
      setQpayInvoiceId(data.invoice_id || "");
    } catch {
      alert("QPay сервертэй холбогдож чадсангүй.");
    } finally {
      qpayInvoiceRequestInFlight.current = false;
      setIsCreatingQpayInvoice(false);
    }
  }}
  className="w-full border border-white/20 mt-3 py-4 disabled:cursor-wait disabled:opacity-60"
>
  {isCreatingQpayInvoice ? "Нэхэмжлэл үүсгэж байна..." : "QPAY"}
</button>
{qpayUrls.length > 0 && (
  <div className="mt-4 space-y-3 max-h-[55vh] overflow-y-auto overscroll-contain touch-pan-y">
    <p className="text-center text-white">
      Төлбөр төлөх банкаа сонгоно уу
    </p>

    {qpayUrls.map((bank: { name: string; link: string }, index: number) => (
      <button
        key={`${bank.name}-${index}`}
        onClick={() => {
          window.location.href = bank.link;
        }}
        className="w-full border border-white/20 mt-3 py-4"
      >
        {bank.name} — Төлөх
      </button>
    ))}
  </div>
)}
<button
  type="button"
  onClick={async () => {
    try {
      if (!qpayInvoiceId) {
        alert("Эхлээд QPay нэхэмжлэл үүсгэнэ үү.");
        return;
      }

      const total = cartItems.reduce((sum, item) => {
        return sum + Number(String(item.price).replace(/[^\d]/g, ""));
      }, 0);
      const paymentCheck = await fetch("/api/qpay/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceId: qpayInvoiceId }),
      });
      const paymentData = await paymentCheck.json();

      if (
        !paymentCheck.ok ||
        !paymentData.paid ||
        Number(paymentData.paidAmount) < total
      ) {
        alert("Төлбөр бүрэн баталгаажаагүй байна. QPay төлбөрөө шалгана уу.");
        return;
      }

      const supabase = getBrowserSupabase();
      if (!supabase) {
        alert("Дэлгүүрийн холболт тохируулаагүй байна.");
        return;
      }
      const { error } = await supabase.from("orders").insert([
        {
          customer_name: customerName,
          customer_phone: customerPhone,
          customer_address: customerAddress,
          payment_method: paymentMethod,
          items: cartItems,
          total,
        },
      ]);

      if (error) {
        alert("Захиалга хадгалахад алдаа гарлаа: " + error.message);
        return;
      }

      alert(
        "Захиалга амжилттай бүртгэгдлээ.\n\n" +
          "Нэр: " + customerName + "\n" +
          "Утас: " + customerPhone + "\n" +
          "Хаяг: " + customerAddress + "\n" +
          "Төлбөрийн хэлбэр: " + paymentMethod + "\n" +
          "Нийт дүн: " + total.toLocaleString() + "₮"
      );

      setCheckoutOpen(false);
      setProducts((prevProducts) =>
        prevProducts.map((product) => {
          const orderedCount = cartItems.filter(
            (item) => item.name === product.name
          ).length;

          return {
            ...product,
            stock: Math.max(0, product.stock - orderedCount),
          };
        })
      );
      setCart(0);
      setCartItems([]);
    } catch (error) {
      console.error("Төлбөр шалгахад алдаа:", error);
      alert("Төлбөр шалгахад алдаа гарлаа. Дахин оролдоно уу.");
    }
  }}
  className="w-full bg-white text-black mt-3 py-4 font-bold"
>
  ТӨЛБӨР ШАЛГАХ
</button>
    </div>
)}
    </div>
  </div>
)}
  </main>
  );
}
