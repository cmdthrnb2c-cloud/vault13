"use client";

import { colorOnly, defaultColor, oneSize } from "@/lib/product-options";
import { Gallery, usePullDismiss } from "./TouchGallery";
import { Heart, matches, Sale, SearchBar, useCatalog } from "./ShopTools";
import { categories, sizeCategory } from "@/lib/product-categories";
import { useState, useEffect, useRef } from "react";
import { getBrowserSupabase } from "@/lib/supabase-browser";
import { CULTURE_HERO_IMAGE } from "@/lib/storefront-images";
import { cartLineQuantity, cartTotal, cartUnitPrice } from "@/lib/cart";
import Link from "next/link";
import { BrandLogo } from "./BrandLogo";
import { Snowfall } from "./Snowfall";
type ProductVariant = {
  color: string;
  price?: number;
  images: string[];
  availability: "IN_STOCK" | "PREORDER";
  sizes: { size: string; stock: number }[];
};

type Product = {
  original_price?: number | null;
  size_guide?: string | null;
  hidden?: boolean;
  id?: number;
  name: string;
  category: string;
  price: string;
  stock: number;
  image: string;
  images?: string[];
  videos?: string[];
  availability?: string;
  store?: string;
  description?: string;
  variants?: ProductVariant[];
  variantColor?: string;
  variantSize?: string;
  quantity?: number;
};

const isWatchProduct = (product: Product) => {
  const explicitStore = String(product.store ?? "").trim().toLowerCase();
  const category = String(product.category ?? "").trim().toUpperCase();
  return explicitStore
    ? ["watch", "watches"].includes(explicitStore)
    : categories(category).some(x => ["WATCH", "WATCHES", "ЦАГ"].includes(x));
};

const deliveryDescription =
  "Хотын А бүсэд хүргэлт үнэгүй, А бүсээс гадуур 8,000₮, захиалсан өдөртөө очно. Хөдөө орон нутаг руу унаанд тавьж явуулна. Унааны төлбөрийг харилцагч төлнө.";

const preorderDescription =
  "100% урьдчилгаа төлбөртэй. Захиалга баталгаажсан өдрөөс хойш 6–9 хоногт ирнэ.";

const cultureCategories = [
  ["MUSIC & BAND MERCH", "MUSIC / MERCH", "culture-music-merch.jpg", "MUSIC_MERCH", "culture_music_merch"],
  ["FOOTWEAR", "SNEAKERS / BOOTS", "culture-footwear.jpg", "FOOTWEAR", "culture_footwear"],
  ["CLOTHING", "HOODIE / T-SHIRT", "culture-clothing.jpg", "CLOTHING", "culture_clothing"],
  ["FILM & CINEMA", "POSTERS / COLLECTIBLES", "culture-film-cinema.jpg", "FILM_CINEMA", "culture_film_cinema"],
  ["MUSIC & VINYL", "VINYL / CD / CASSETTE", "culture-vinyl.jpg", "MUSIC_VINYL", "culture_music_vinyl"],
  ["ACCESSORIES", "CAPS / BAGS / MORE", "culture-accessories.jpg", "ACCESSORIES", "culture_accessories"],
];

function CategoryMark({ name }: { name: string }) {
  const common = { width: 16, height: 16, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.2, "aria-hidden": true as const };
  if (name === "FOOTWEAR") {
    return <svg {...common}><path d="M2 10.5h8.2l3.3-2.2.5 1.4-2.2 1.3H2.8A1.5 1.5 0 0 1 2 9.6v.9Z" /><path d="M2 10.5V7.2c0-.8.7-1.5 1.6-1.5h2.2" /></svg>;
  }
  if (name === "CLOTHING") {
    return <svg {...common}><path d="M5.2 2.5 8 3.8l2.8-1.3L13.5 5 11 6.4V13H5V6.4L2.5 5l2.7-2.5Z" /></svg>;
  }
  if (name === "FILM_CINEMA") {
    return <svg {...common}><rect x="2" y="3.5" width="12" height="9" rx="1" /><path d="M5 3.5v9M11 3.5v9M2 6.5h3M11 6.5h3M2 9.5h3M11 9.5h3" /></svg>;
  }
  if (name === "MUSIC_VINYL") {
    return <svg {...common}><circle cx="8" cy="8" r="5.2" /><circle cx="8" cy="8" r="1.3" /></svg>;
  }
  if (name === "ACCESSORIES") {
    return <svg {...common}><path d="M4 6.5h8v6.2a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6.5Z" /><path d="M6 6.5V5a2 2 0 0 1 4 0v1.5" /></svg>;
  }
  return <svg {...common}><path d="M6 12.5V4.2L12.5 3v7.2" /><circle cx="4.5" cy="12" r="1.5" /><circle cx="11" cy="10.2" r="1.5" /></svg>;
}

const isPreorderProduct = (product: Product) =>
  ["PREORDER", "ЗАХИАЛГААР"].includes(
    String(product.availability ?? "").trim().toUpperCase()
  );

const formatPrice = (value: string | number) => {
  const raw = String(value ?? "").trim();
  if (!raw) return "Үнэ тодорхойгүй";
  if (/[₮$€¥]/.test(raw)) return raw;
  const amount = Number(raw.replace(/[^0-9.]/g, ""));
  return Number.isFinite(amount) && amount > 0
    ? `${Math.round(amount).toLocaleString("en-US")}₮`
    : raw;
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
export function Storefront({ store }: { store: "watches" | "culture" }) {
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
    setProducts(data.filter(p=>!p.hidden));
    }
  };

  fetchProducts();
  fetch("/api/storefront-media", { cache: "no-store" })
    .then((response) => response.json())
    .then((result) => setStorefrontMedia(result.media ?? {}))
    .catch((error) => console.error("Storefront media load error:", error));
}, []);
const [selectedCategory, setSelectedCategory] = useState("ALL");
const [expandedCategory, setExpandedCategory] = useState<string | null>(null);
const selectCategory = (category: string) => {
  setSelectedCategory(category);

setTimeout(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("shop")?.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "start",
    });
  }, 100);
};
const [cart, setCart] = useState(0);
const [cartItems, setCartItems] = useState<Product[]>(() => {
  if (typeof window === "undefined") return [];
  const saved = localStorage.getItem("vault13-cart");
  return saved ? JSON.parse(saved) : [];
});
useEffect(() => {
  localStorage.setItem("vault13-cart", JSON.stringify(cartItems));
  const itemCount = cartItems.reduce((sum, item) => sum + cartLineQuantity(item.quantity), 0);
  const syncCartCount = window.setTimeout(() => setCart(itemCount), 0);
  return () => window.clearTimeout(syncCartCount);
}, [cartItems]);
const [cartAddedNotice, setCartAddedNotice] = useState(false);
const cartAddedNoticeTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
const showCartAddedNotice = () => {
  setCartAddedNotice(true);
  if (cartAddedNoticeTimeout.current) clearTimeout(cartAddedNoticeTimeout.current);
  cartAddedNoticeTimeout.current = setTimeout(() => {
    setCartAddedNotice(false);
    cartAddedNoticeTimeout.current = null;
  }, 2000);
};
useEffect(
  () => () => {
    if (cartAddedNoticeTimeout.current) clearTimeout(cartAddedNoticeTimeout.current);
  },
  []
);
 const [paymentMethod, setPaymentMethod] = useState("");
const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
useEffect(() => {
  if (store !== "culture" || typeof window === "undefined") return;
  const params = new URLSearchParams(window.location.search);
  const category = params.get("category");
  if (!category) return;
  const applyCategory = window.setTimeout(() => setSelectedCategory(category), 0);
  return () => window.clearTimeout(applyCategory);
}, [store]);
useEffect(() => {
  if (store !== "culture" || products.length === 0 || typeof window === "undefined") return;
  const id = new URLSearchParams(window.location.search).get("product");
  if (!id) return;
  const found = products.find((product) => String(product.id) === id);
  if (!found) return;
  const openProduct = window.setTimeout(() => setSelectedProduct(found), 0);
  return () => window.clearTimeout(openProduct);
}, [products, store]);
const [activeProductImage, setActiveProductImage] = useState("");
const [selectedVariantIndex, setSelectedVariantIndex] = useState(0);
const [chosenSize, setSelectedSize] = useState("");
const [selectedQuantity, setSelectedQuantity] = useState(1);
const [popularIds, setPopularIds] = useState<number[]>([]);

const selectedVariant = selectedProduct?.variants?.[selectedVariantIndex] ?? null;
const isVariantProduct = Boolean(
  selectedProduct &&
  sizeCategory(selectedProduct.category) &&
  selectedProduct.variants?.length
);
const selectedSize = colorOnly(selectedVariant) ? oneSize : chosenSize;
const selectedVariantPreorder = selectedVariant?.availability === "PREORDER";
const selectedSizeStock =
  selectedVariant?.sizes.find((item) => item.size === selectedSize)?.stock ?? 0;

const reservedForSelection = selectedProduct
  ? cartItems.reduce((sum, item) => {
      const sameProduct = selectedProduct.id
        ? Number(item.id) === Number(selectedProduct.id)
        : item.name === selectedProduct.name;
      if (!sameProduct) return sum;
      if (isVariantProduct) {
        if (!selectedVariant || !selectedSize) return sum;
        if (item.variantColor !== selectedVariant.color || item.variantSize !== selectedSize) return sum;
      }
      return sum + cartLineQuantity(item.quantity);
    }, 0)
  : 0;

const cultureQuantityCap = (() => {
  if (store !== "culture" || !selectedProduct) return 99;
  if (isVariantProduct) {
    if (selectedVariantPreorder) return 99;
    if (!selectedSize) return 99;
    return Math.min(99, Math.max(0, selectedSizeStock - reservedForSelection));
  }
  if (isPreorderProduct(selectedProduct)) return 99;
  return Math.min(99, Math.max(0, selectedProduct.stock - reservedForSelection));
})();

const addSelectedProductToCart = () => {
  if (!selectedProduct) return false;

  const quantity = store === "culture" ? Math.min(99, Math.max(1, selectedQuantity)) : 1;
  let cartItem: Product = selectedProduct;

  if (isVariantProduct) {
    if (!selectedVariant || !selectedSize) {
      alert("Өнгө болон размер сонгоно уу.");
      return false;
    }

    if (!selectedVariantPreorder && selectedSizeStock <= 0) {
      alert("Сонгосон размерын үлдэгдэл дууссан байна.");
      return false;
    }

    cartItem = {
      ...selectedProduct,
      price: String(selectedVariant.price ?? selectedProduct.price),
      image: selectedVariant.images?.[0] || selectedProduct.image,
      availability: selectedVariant.availability,
      variantColor: selectedVariant.color,
      variantSize: selectedSize,
    };
  }

  if (store === "culture" && (cultureQuantityCap < 1 || quantity > cultureQuantityCap)) {
    alert("Үлдэгдэл хүрэлцэхгүй байна.");
    return false;
  }

  if (store === "culture") {
    cartItem = { ...cartItem, quantity };
  }

  setCartItems((prev) => [...prev, cartItem]);
  setCart((prev) => prev + quantity);
  showCartAddedNotice();
  setSelectedProduct(null);
  return true;
};

useEffect(() => {
  if (!selectedProduct) return;
  const previousOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  const resetSelection = window.setTimeout(() => {
    setSelectedVariantIndex(0);
    setSelectedSize("");
    setSelectedQuantity(1);
    setActiveProductImage(
      selectedProduct.variants?.[0]?.images?.[0] || selectedProduct.image
    );
  }, 0);
  return () => {
    window.clearTimeout(resetSelection);
    document.body.style.overflow = previousOverflow;
  };
}, [selectedProduct]);
useEffect(() => {
  if (store !== "culture") return;
  const clampQuantity = window.setTimeout(() => {
    setSelectedQuantity((current) => {
      if (cultureQuantityCap <= 0) return 1;
      return Math.min(Math.max(1, current), cultureQuantityCap);
    });
  }, 0);
  return () => window.clearTimeout(clampQuantity);
}, [store, cultureQuantityCap]);
useEffect(() => {
  fetch("/api/popular-products", { cache: "no-store" })
    .then((response) => response.json())
    .then((result) => {
      const ranked = Array.isArray(result.ranked) ? result.ranked : [];
      setPopularIds(
        ranked
          .map((item: { id?: number }) => Number(item.id))
          .filter((id: number) => Number.isSafeInteger(id))
      );
    })
    .catch((error) => console.error("Popular products load error:", error));
}, [store]);
const popularProducts = popularIds
  .map((id) => products.find((product) => Number(product.id) === id))
  .filter((product): product is Product => product !== undefined && (store === "watches" ? isWatchProduct(product) : !isWatchProduct(product)))
  .slice(0, 4);
const [cartOpen, setCartOpen] = useState(false);
const [checkoutOpen, setCheckoutOpen] = useState(false);
const [customerName, setCustomerName] = useState("");
const [checkoutStep, setCheckoutStep] = useState(1);
const [customerPhone, setCustomerPhone] = useState("");
const [customerAddress, setCustomerAddress] = useState("");
const [qpayUrls, setQpayUrls] = useState<QPayUrl[]>([]);
const [qpayInvoiceId, setQpayInvoiceId] = useState("");
const [qpayOrderId, setQpayOrderId] = useState<number | null>(null);
const [qpayCheckoutToken, setQpayCheckoutToken] = useState("");
const [isCreatingQpayInvoice, setIsCreatingQpayInvoice] = useState(false);
const qpayInvoiceRequestInFlight = useRef(false);
const catalog = useCatalog();
const dismissProduct = usePullDismiss(()=>setSelectedProduct(null));
const storeProducts = products.filter(p=>isWatchProduct(p)===(store==="watches"));
const visibleProducts = products
  .filter((product) => {
    const isWatch = isWatchProduct(product);
    const belongsToStore = store === "watches" ? isWatch : !isWatch;
    const categoryGroups: Record<string, string[]> = {
      MUSIC_MERCH: ["MUSIC", "MERCH", "BAND MERCH", "MUSIC MERCH", "BAND"],
      FOOTWEAR: ["SHOES", "FOOTWEAR", "SNEAKERS", "BOOTS", "GUTAL"],
      CLOTHING: ["HOODIE", "HOODIES", "T-SHIRT", "TSHIRT", "T-SHIRTS", "TSHIRTS", "CLOTHING", "JACKET", "PANTS"],
      FILM_CINEMA: ["FILM", "CINEMA", "MOVIE", "POSTER", "COLLECTIBLES"],
      MUSIC_VINYL: ["VINYL", "CD", "CASSETTE", "MUSIC"],
      ACCESSORIES: ["ACCESSORIES", "CAP", "CAPS", "BEANIE", "BAG", "BAGS"],
    };
    const matchesCategory = selectedCategory === "ALL" ||
      categories(product.category).some(category =>
        category === selectedCategory ||
        (selectedCategory === "WATCHES" && ["WATCH", "ЦАГ"].includes(category)) ||
        categoryGroups[selectedCategory]?.includes(category));
    return belongsToStore && matchesCategory && matches(product,catalog.filters,catalog.favorites);
  });
const similar = selectedProduct ? storeProducts.filter(p =>
  p.id !== selectedProduct.id && categories(p.category).some(c=>categories(selectedProduct.category).includes(c))
).slice(0,4) : [];
const photos = selectedProduct ? [...new Set([
  ...(isVariantProduct ? selectedVariant?.images ?? [] : []),
  selectedProduct.image, ...(selectedProduct.images ?? [])
].filter(Boolean))] : [];
return (

 <main className={`vault-storefront relative min-h-screen bg-[#100d0d] text-[#f3eee6] ${store === "culture" ? "vault-culture" : "vault-watches"}`}>
      <Snowfall className="z-[70]" />
      {cartAddedNotice && (
        <div
          role="status"
          className="pointer-events-none fixed left-1/2 top-24 z-[120] -translate-x-1/2 border border-white/20 bg-zinc-950 px-5 py-3 text-sm text-white shadow-lg"
        >
          Сагсанд амжилттай нэмэгдлээ
        </div>
      )}
      {/* NAVBAR */}
      <nav className="fixed top-0 z-50 w-full border-b border-[#6e2430]/35 bg-[#100d0d]/92 backdrop-blur-xl">
        <div className="mx-auto flex min-h-[76px] max-w-7xl items-center justify-between gap-5 px-5 sm:px-8">
          <Link href="/" aria-label="VAULT 13 home" className="shrink-0"><BrandLogo /></Link>
          <div className="hidden items-center gap-4 text-[10px] font-medium tracking-[0.16em] text-white/65 lg:gap-8 md:flex">
            <a href="/watches" className={`transition hover:text-white ${store === "watches" ? "text-[#d7bd8d]" : ""}`}>WATCHES</a><a href="/culture" className={`transition hover:text-white ${store === "culture" ? "text-[#d7bd8d]" : ""}`}>CULTURE</a><a href="#popular" className="transition hover:text-white">ЭРЭЛТТЭЙ</a><a href="#shop" className="transition hover:text-white">ДЭЛГҮҮР</a><a href="#faq" className="transition hover:text-white">FAQ</a><a href="#contact" className="transition hover:text-white">ХОЛБОО БАРИХ</a><a href={store === "culture" ? "https://ig.me/m/vault_13_culture" : "https://ig.me/m/vault__13_watches"} className="text-[#d8c7b2] transition hover:text-white">DM ↗</a>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button aria-label="Хадгалсан бараа" title="Хадгалсан бараа" aria-pressed={catalog.filters.saved}
              onClick={()=>{catalog.toggleSaved();selectCategory("ALL");}}
              className="relative grid size-11 place-items-center text-white/85 hover:text-[#d7bd8d] aria-pressed:text-[#d7bd8d]">
              <Heart filled={catalog.filters.saved} size={21}/>
              {storeProducts.some(p=>catalog.favorites.includes(Number(p.id))) && <span className="absolute right-2 top-2 size-1.5 rounded-full bg-[#d7bd8d]"/>}
            </button>
            <button onClick={() => setCartOpen(true)} className="shrink-0 rounded-full border border-white/20 px-4 py-2.5 text-[10px] font-semibold tracking-[0.14em] transition hover:border-white/50 hover:bg-white hover:text-black sm:px-5">САГС ({cart})</button>
          </div>
        </div>
        <div className="flex gap-6 overflow-x-auto border-t border-white/[0.06] px-5 py-3 text-[10px] tracking-[0.14em] text-white/55 md:hidden">
          <a href="/watches" className="shrink-0">WATCHES</a><a href="/culture" className="shrink-0">CULTURE</a><a href="#popular" className="shrink-0">ЭРЭЛТТЭЙ</a><a href="#shop" className="shrink-0">ДЭЛГҮҮР</a><a href="#faq" className="shrink-0">FAQ</a><a href="#contact" className="shrink-0">ХОЛБОО БАРИХ</a><a href={store === "culture" ? "https://ig.me/m/vault_13_culture" : "https://ig.me/m/vault__13_watches"} className="shrink-0">DM ↗</a>
        </div>
      </nav>

      {/* HERO */}
      {store === "culture" ? (
      <section id="home" className="vault-store-hero relative isolate flex w-full min-w-0 items-end overflow-hidden border-b border-[#c4a484]/15 bg-[#100d0d] pt-10 max-md:mt-[7.3125rem] md:min-h-[74vh] md:pt-36">
        <div
          className="vault-store-hero-image absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url("${CULTURE_HERO_IMAGE}")` }}
          aria-hidden="true"
        />
        <div className="vault-culture-hero-blend absolute inset-0" aria-hidden="true" />
        <div className="relative mx-auto w-full min-w-0 max-w-7xl px-5 pb-6 sm:px-8 md:pb-14 lg:pb-16">
          <p className="mb-3 text-[9px] font-semibold tracking-[0.32em] text-[#d8c7b2] sm:text-[10px]">VAULT 13 · CULTURE</p>
          <h1 className="max-w-3xl font-serif text-[clamp(3.2rem,12vw,7rem)] leading-[0.88] tracking-[-0.045em] text-[#f3eee6]">
            Culture,<br /><span className="italic text-[#d2bba6]">collected.</span>
          </h1>
          <p className="mt-5 max-w-xl text-sm leading-7 text-white/80 sm:text-base">
            Apparel, footwear, band merch and vinyl—curated for those who know what they love.
          </p>
          <a href="#shop" className="mt-6 inline-flex min-h-12 items-center bg-[#6e2430] px-5 text-[10px] font-semibold tracking-[0.16em] text-white transition hover:bg-[#6e2430]/85">
            EXPLORE THE COLLECTION
          </a>
        </div>
      </section>
      ) : (
      <section id="home" className="vault-store-hero relative isolate flex min-h-[76vh] items-end overflow-hidden bg-[#100d0d] pt-32 sm:min-h-[84vh]">
        {store === "watches" ? (
          <div className="vault-store-hero-image absolute inset-0 bg-cover bg-[center_58%]" role="img" aria-label="Watch collection" style={{ backgroundImage: `url("${storefrontMedia.watch_hero || "/products/hero-watch.jpg"}")` }} />
        ) : (
          <>
            <div className="absolute inset-0 bg-cover bg-center opacity-65" style={{ backgroundImage: `url("${storefrontMedia.culture_hero || "/products/hero-culture.jpg"}")` }} />
            <div className="absolute inset-0 bg-gradient-to-t from-[#100d0d] via-[#6e2430]/30 to-[#100d0d]/20" />
          </>
        )}
        <div className="vault-watches-hero-blend absolute inset-0" aria-hidden="true" />
        <div className="relative mx-auto w-full max-w-7xl px-5 pb-14 sm:px-8 sm:pb-20">
          <p className="mb-3 text-[9px] font-semibold tracking-[0.32em] text-white/75 sm:text-[10px]">VAULT 13 · {store === "watches" ? "WATCHES" : "MUSIC · MERCH · STREETWEAR"}</p>
          <h1 className="max-w-2xl text-[2.65rem] font-semibold leading-[0.98] tracking-[-0.055em] sm:text-6xl lg:text-7xl">{store === "watches" ? <>ЦАГНЫ<br /><span className="text-[#d7bd8d]">СОНГОЛТ.</span></> : <>MUSIC.<br /><span className="text-[#d7bd8d]">MERCH.</span><br />CULTURE.</>}</h1>
          <p className="mt-4 max-w-sm text-xs leading-6 text-white/75 sm:text-sm">{store === "watches" ? "Таны хэв маягийг илэрхийлэх онцгой сонголтууд." : "Хөгжим, merch болон streetwear соёлыг нэг дороос."}</p>
        </div>
      </section>
      )}

      {/* CATEGORIES */}
      {store === "culture" ? (
        <section className="border-b border-[#6e2430]/35 bg-[#6e2430]/[0.08] px-5 py-6 sm:px-8 md:py-16">
          <div className="mx-auto max-w-7xl">
            <div className="mb-4 flex items-end md:mb-7 justify-between gap-4">
              <div>
                <p className="mb-2 text-[10px] font-semibold tracking-[0.25em] text-[#c9ad72]">EXPLORE CULTURE</p>
                <h2 className="text-2xl font-semibold tracking-[-0.04em] sm:text-4xl">Ангиллаар үзэх</h2>
              </div>
              <button onClick={() => selectCategory("ALL")} className="shrink-0 text-[10px] font-semibold tracking-[0.15em] text-white/50 transition hover:text-[#d7bd8d]">БҮГДИЙГ ҮЗЭХ ↗</button>
            </div>
            <div
              className="flex snap-x snap-mandatory gap-2 overflow-x-auto pb-2 md:hidden"
              role="region"
              aria-label="Culture ангиллууд"
            >
              {cultureCategories.map(([title, , image, value, assetKey]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={selectedCategory === value}
                  onClick={() => selectCategory(value)}
                  className={`relative h-36 min-w-[9rem] shrink-0 basis-[46%] snap-start overflow-hidden rounded-xl border bg-[#161112] text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#c4a484] ${selectedCategory === value ? "border-[#d7bd8d]" : "border-[#6e2430]/50"}`}
                  style={{ backgroundImage: `linear-gradient(180deg, rgba(12,11,11,0.15) 10%, rgba(12,11,11,0.9) 100%), url("${storefrontMedia[assetKey] || `/products/${image}`}")`, backgroundPosition: "center", backgroundSize: "cover" }}
                >
                  <span className="absolute bottom-3 left-3 right-3 text-[10px] font-semibold leading-4 tracking-[0.1em] text-[#f3eee6]">{title}</span>
                </button>
              ))}
            </div>
            <div className="hidden md:block">
            <div className="culture-panel-row" role="list">
              {cultureCategories.map(([title, subtitle, image, value, assetKey]) => {
                const open = expandedCategory === value;
                const activateCategory = (panel: HTMLElement) => {
                  if (expandedCategory === value) {
                    selectCategory(value);
                    return;
                  }
                  setExpandedCategory(value);
                  window.setTimeout(() => {
                    const row = panel.parentElement;
                    if (!row) return;
                    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                    const panelBox = panel.getBoundingClientRect();
                    const rowBox = row.getBoundingClientRect();
                    const overflowRight = panelBox.right - rowBox.right + 16;
                    const overflowLeft = rowBox.left + 16 - panelBox.left;
                    if (overflowRight > 8) row.scrollBy({ left: overflowRight, behavior: reduceMotion ? "auto" : "smooth" });
                    else if (overflowLeft > 8) row.scrollBy({ left: -overflowLeft, behavior: reduceMotion ? "auto" : "smooth" });
                  }, 560);
                };
                return (
                  <div
                    key={value}
                    role="button"
                    tabIndex={0}
                    aria-expanded={open}
                    aria-label={title}
                    onMouseEnter={() => {
                      if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
                      setExpandedCategory(value);
                    }}
                    onFocus={() => setExpandedCategory(value)}
                    onClick={(event) => activateCategory(event.currentTarget)}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter" && event.key !== " ") return;
                      event.preventDefault();
                      activateCategory(event.currentTarget);
                    }}
                    className={`culture-panel border bg-[#161112] text-left ${open ? "is-open border-[#6e2430]/60" : "border-[#6e2430]/35"} ${selectedCategory === value ? "border-[#8e2a38]" : ""}`}
                    style={{ backgroundImage: `linear-gradient(180deg, rgba(12,11,11,0.55), rgba(12,11,11,0.9)), url("${storefrontMedia[assetKey] || `/products/${image}`}")`, backgroundPosition: "center", backgroundSize: "cover" }}
                  >
                    <span className={`pointer-events-none absolute top-6 max-h-[70%] text-[11px] font-semibold leading-4 tracking-[0.14em] text-[#f3eee6] [writing-mode:vertical-rl] ${open ? "left-5" : "left-1/2 -translate-x-1/2"}`}>
                      {title}
                    </span>
                    <span className={`pointer-events-none absolute bottom-5 text-[#d7bd8d] ${open ? "left-5" : "left-1/2 -translate-x-1/2"}`} aria-hidden="true">
                      <CategoryMark name={value} />
                    </span>
                    <div className="culture-panel-copy absolute inset-x-0 bottom-0 px-5 pb-14 pl-14" aria-hidden={!open}>
                      <p className="max-w-full text-sm leading-6 tracking-[0.04em] text-white/75">{subtitle}</p>
                      <span className="mt-4 inline-flex text-[10px] font-semibold tracking-[0.16em] text-[#d7bd8d]">ҮЗЭХ ↗</span>
                    </div>
                  </div>
                );
              })}
            </div>
            </div>
            <div className="mt-7 hidden gap-3 overflow-x-auto pb-1 md:flex">
              {["ALL", "MUSIC_MERCH", "FOOTWEAR", "CLOTHING", "FILM_CINEMA", "MUSIC_VINYL", "ACCESSORIES"].map((value, index) => {
                const labels = ["БҮГД", "BAND MERCH", "FOOTWEAR", "CLOTHING", "FILM", "VINYL", "ACCESSORIES"];
                return (
                  <button key={value} onClick={() => selectCategory(value)} className={`shrink-0 rounded-full px-4 py-2.5 text-[9px] font-semibold tracking-[0.12em] transition ${selectedCategory === value ? "border border-[#8e2a38] bg-[#6e2430] text-white" : "border border-white/10 text-white/55 hover:border-[#6e2430] hover:text-white"}`}>
                    {labels[index]}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      ) : (
        <section className="border-b border-[#6e2430]/30 bg-[#6e2430]/[0.08] py-5">
          <div className="mx-auto flex max-w-7xl gap-3 overflow-x-auto px-5 sm:px-8">
            {[["ALL", "БҮГД"], ["WATCHES", "ЦАГ"], ["ACCESSORIES", "АКСЕССУАР"]].map(([value, label]) => (
              <button key={value} onClick={() => selectCategory(value)} className={`shrink-0 rounded-full px-5 py-3 text-[10px] font-semibold tracking-[0.13em] transition ${selectedCategory === value ? "border border-[#8e2a38] bg-[#6e2430] text-white" : "border border-white/10 text-white/55 hover:border-[#6e2430] hover:text-white"}`}>
                {label}
              </button>
            ))}
          </div>
        </section>
      )}

      <section id="popular" className="vault-popular-section scroll-mt-28 border-y border-[#6e2430]/35 bg-[#6e2430]/[0.14] px-5 py-10 sm:px-8 sm:py-14">
        <div className="mx-auto max-w-7xl">
          <div className="mb-6 flex items-end justify-between gap-4">
            <div>
              <p className="mb-2 text-[9px] tracking-[0.26em] text-[#d8c7b2]">ЗАХИАЛГЫН ТООГООР</p>
              <h2 className="font-serif text-3xl sm:text-5xl">Эрэлттэй</h2>
            </div>
            {popularProducts.length > 0 && <span className="pb-1 text-[9px] tracking-[0.16em] text-white/50">TOP {popularProducts.length}</span>}
          </div>
          {popularProducts.length > 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-5">
              {popularProducts.map((product, index) => (
                <button
                  key={`popular-${product.id ?? product.name}`}
                  type="button"
                  onClick={() => setSelectedProduct(product)}
                  className="vault-product-card vault-catalog-card vault-popular-card group min-w-0 text-left"
                  style={{ animationDelay: `${index * 90}ms` }}
                >
                  <span className="vault-card-image relative block aspect-[4/5] overflow-hidden border border-white/15 bg-[#100d0d]">
                    <img src={product.image} alt={product.name} className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.04]" />
                    <span className="absolute left-3 top-3 flex h-8 w-8 items-center justify-center rounded-full border border-white/35 bg-[#6e2430]/90 font-serif text-sm">0{index + 1}</span>
                  </span>
                  <span className="mx-2 mt-3 block text-[8px] tracking-[0.18em] text-white/45">{product.category}</span>
                  <span className="mx-2 mt-1 block line-clamp-2 min-h-10 text-xs leading-5 text-[#f3eee6] sm:text-sm">{product.name}</span>
                  <span className="mx-2 mt-1 mb-2 block text-xs text-[#d8c7b2]">{formatPrice(product.price)}<Sale before={product.original_price} now={product.price}/></span>
                </button>
              ))}
            </div>
          ) : (
            <p className="max-w-xl text-sm leading-6 text-white/55">Захиалгын мэдээлэл бүрдэх үед эрэлттэй барааг энд харуулна.</p>
          )}
        </div>
      </section>

      {/* PRODUCTS */}
      <section id="shop" className="vault-product-area scroll-mt-28 mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-18">
       {store === "culture" && (
  <button
    onClick={() => {
      setSelectedCategory("ALL");
      document.getElementById("home")?.scrollIntoView({
        behavior: "smooth",
      });
    }}
    className="mt-5 text-xs tracking-widest text-[#c9ad72]"
  >
    ← АНГИЛАЛ РУУ БУЦАХ
  </button>
)}
        <div className="mb-3 flex items-end justify-between gap-4">
          <div><p className="mb-2 text-[10px] font-semibold tracking-[0.25em] text-[#d8c7b2]">VAULT 13 / {store === "watches" ? "WATCHES" : "CULTURE"}</p><h2 className="font-serif text-3xl tracking-[-0.04em] sm:text-5xl">{catalog.filters.saved ? "Хадгалсан" : store === "watches" ? "Сонгосон цагнууд" : selectedCategory === "ALL" ? "ALL PRODUCTS" : "Сонгосон ангилал"}</h2></div>
          <span className="pb-1 text-[10px] tracking-[0.16em] text-white/35">V13</span>
        </div>
        <SearchBar items={storeProducts} catalog={catalog} count={visibleProducts.length} reset={()=>setSelectedCategory("ALL")}/>
        <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-3">
  {visibleProducts
  .map((product, index) => {
    const needsSize = Boolean(sizeCategory(product.category) && product.variants?.length);
    const canAddToCart = needsSize || isPreorderProduct(product) || product.stock > 0;

    return (
    <div
      key={index}
      className="vault-product-card vault-catalog-card group cursor-pointer overflow-hidden border border-[#6e2430]/30 bg-[#161112] p-2 transition duration-300 hover:-translate-y-1 hover:border-[#6e2430] sm:p-3"
      onClick={() => setSelectedProduct(product)}
    >
    <div className="vault-card-image relative aspect-[4/5] overflow-hidden bg-[#151515]">
      {product.id && <button type="button" aria-label={product.name + " хадгалах"} aria-pressed={catalog.favorites.includes(product.id)}
        className="absolute right-0 top-0 z-10 grid size-11 place-items-center text-white aria-pressed:text-[#ff8998]"
        onClick={e=>{e.stopPropagation();catalog.toggle(Number(product.id));}}><span className="grid size-6 place-items-center rounded-full bg-black/40 backdrop-blur-sm"><Heart size={14} filled={catalog.favorites.includes(product.id)}/></span></button>}
      <button
        type="button"
        aria-label={`${product.name} барааг үзэх`}
        onClick={(e) => {
          e.stopPropagation();
          setSelectedProduct(product);
        }}
        className="block h-full w-full focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#c4a484]"
      >
        <img
          src={product.image}
          alt={product.name}
          className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.04]"
        />
      </button>
    </div>

      <div className="px-3 pb-4 pt-3 sm:px-4 sm:pb-5 sm:pt-4">
        <p className="text-xs tracking-widest text-gray-500">
          {product.category}
        </p>

        <h3 className="mt-2 line-clamp-2 min-h-[3rem] text-sm font-semibold leading-6 tracking-tight sm:text-base">
          {product.name}
        </h3>

        <p className="mt-2 text-sm text-[#e6d5c3]">{formatPrice(product.price)}<Sale before={product.original_price} now={product.price}/></p>

<div className="mt-3">
  {isPreorderProduct(product) ? (
    <span className="inline-flex max-w-full items-center gap-2 rounded-full border border-[#f26a35]/15 bg-[#3a1e12] px-3 py-1.5 text-[9px] font-semibold tracking-[0.08em] text-[#ff713d]"><span aria-hidden="true">◷</span><span className="truncate">УРЬДЧИЛСАН ЗАХИАЛГА</span></span>
  ) : (needsSize ? product.variants?.some(v=>v.availability==="IN_STOCK" && v.sizes.some(row=>row.stock>0)) : product.stock > 0) ? (
    <span className="inline-flex items-center gap-2 rounded-full border border-[#18b957]/15 bg-[#092b1b] px-3 py-1.5 text-[9px] font-semibold tracking-[0.08em] text-[#20c866]"><span className="h-2 w-2 rounded-full bg-[#18c65b]" />БЭЛЭН</span>
  ) : (
    <span className="inline-flex rounded-full border border-red-400/25 bg-red-400/10 px-3 py-1.5 text-[9px] font-semibold tracking-[0.12em] text-red-300">ДУУССАН</span>
  )}
</div>


{canAddToCart ? (
  <button
    type="button"
onClick={(e) => {
  e.stopPropagation();

  if (needsSize) { setSelectedProduct(product); return; }
  setCart((prev) => prev + 1);
  setCartItems((prev) => [...prev, product]);
  showCartAddedNotice();

  const fbq = typeof window !== "undefined" ? (window as Window & { fbq?: (...args: unknown[]) => void }).fbq : undefined;
  if (typeof fbq === "function") {
    fbq("track", "AddToCart", {
      content_name: product.name,
      content_ids: [String(product.name)],
      content_type: "product",
    });
  }
}}

    className="vault-card-action mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-[#8e2a38] bg-[#6e2430] px-3 py-2 text-[10px] font-semibold tracking-[0.1em] text-white transition hover:bg-[#8e2a38]"
  >
    <span aria-hidden="true" className="text-lg leading-none">+</span> {needsSize ? product.variants?.every(colorOnly) ? "ӨНГӨ СОНГОХ" : "РАЗМЕР СОНГОХ" : "САГСАНД НЭМЭХ"}
  </button>
) : (
  <button
    disabled
    className="mt-5 w-full cursor-not-allowed rounded-full border border-[#6e2430]/30 bg-[#6e2430]/[0.08] py-3 text-[10px] font-semibold tracking-[0.14em] text-white/40"
  >
    SOLD OUT
  </button>
)}
      </div>
    </div>
  );
})}
</div>
        </section>

        <section id="faq" className="scroll-mt-28 border-t border-[#6e2430]/30 bg-[#6e2430]/[0.08] px-5 py-12 sm:px-8 sm:py-16">
          <div className="mx-auto max-w-7xl">
            <p className="text-[10px] tracking-[0.26em] text-[#c4a484]">ТУСЛАМЖ</p>
            <h2 className="mt-3 font-serif text-3xl sm:text-5xl">Түгээмэл асуулт</h2>
            <div className="mt-8 divide-y divide-white/10 border-y border-white/10">
              {[
                ["Хүргэлт хэд вэ?", "Хотын А бүсэд хүргэлт үнэгүй, А бүсээс гадуур 8,000₮, захиалсан өдөртөө очно."],
                ["Хөдөө хүргэх үү?", "Хөдөө орон нутаг руу унаанд тавьж явуулна. Унааны төлбөрийг харилцагч төлнө."],
                ["Вэбээр яаж төлөх вэ?", "Сагсанд нэр, утас, хүргэлтийн хаягаа үлдээгээд QPay-ээр төлнө."],
                ["Урьдчилсан захиалга хэзээ ирэх вэ?", "100% урьдчилгаа төлбөртэй. Захиалга баталгаажсан өдрөөс хойш 6–9 хоногт ирнэ."],
              ].map(([question, answer]) => (
                <details key={question} className="py-4">
                  <summary className="cursor-pointer list-none font-serif text-lg text-[#f3eee6]">{question}</summary>
                  <p className="mt-3 max-w-2xl text-sm leading-7 text-white/60">{answer}</p>
                </details>
              ))}
            </div>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href={store === "culture" ? "https://ig.me/m/vault_13_culture" : "https://ig.me/m/vault__13_watches"} className="inline-flex min-h-12 items-center bg-[#6e2430] px-5 text-[10px] font-semibold tracking-[0.16em] text-white">{store === "culture" ? "CULTURE DM ↗" : "WATCHES DM ↗"}</a>
              <a href="tel:97078707" className="inline-flex min-h-12 items-center border border-[#c4a484]/40 px-5 text-[10px] tracking-[0.16em] text-[#eadccb]">9707 8707</a>
            </div>
          </div>
        </section>

      <footer id="contact" className="mt-20 border-t border-white/10 bg-[#080808] px-5 py-14 sm:px-8 sm:py-20">
        <div className="mx-auto grid max-w-7xl gap-12 md:grid-cols-[1.1fr_0.9fr]">
          <div id="about">
            <p className="text-[10px] font-semibold tracking-[0.28em] text-[#c9ad72]">ABOUT VAULT 13</p>
            <h2 className="mt-5 max-w-lg text-3xl font-semibold leading-tight tracking-[-0.04em] sm:text-5xl">Сонголт бүрт өөрийн өнгө төрх.</h2>
            <p className="mt-5 max-w-md text-sm leading-7 text-white/50">VAULT 13 — цаг, хувцас болон өдөр тутмын хэрэглээний бүтээгдэхүүнийг нэг дороос.</p>
          </div>
          <div className="md:justify-self-end md:text-right">
            <p className="text-[10px] font-semibold tracking-[0.28em] text-white/35">ХОЛБОО БАРИХ</p>
            <a href="tel:97078707" className="mt-4 inline-block text-3xl font-semibold tracking-tight text-white transition hover:text-[#d7bd8d] sm:text-4xl">9707 8707</a>
            <p className="mt-3 text-xs text-white/45">Улаанбаатар, Монгол</p>{store === "culture" ? (
              <a href="https://ig.me/m/vault_13_culture" className="mt-2 inline-block text-xs text-white/45">Instagram: @vault_13_culture</a>
            ) : (
              <a href="https://ig.me/m/vault__13_watches" className="mt-2 inline-block text-xs text-white/45">Instagram: @vault__13_watches</a>
            )}
          </div>
        </div>
        <div className="mx-auto mt-14 flex max-w-7xl flex-col justify-between gap-3 border-t border-white/10 pt-6 sm:flex-row"><BrandLogo className="opacity-70" /><span className="self-end text-[10px] tracking-[0.12em] text-white/30 sm:self-center">© 2026 ALL RIGHTS RESERVED</span></div>
      </footer>
  {selectedProduct && (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-black/90 p-0 sm:p-4"
      onClick={() => setSelectedProduct(null)}
    >
      <div
        ref={dismissProduct}
        role="dialog"
        aria-modal="true"
        aria-label={`Барааны мэдээлэл — ${selectedProduct.name}`}
        className="relative flex h-[100dvh] max-h-[100dvh] w-full max-w-6xl flex-col overflow-hidden border border-[#b99a63]/20 bg-[#050505] shadow-2xl sm:h-auto sm:max-h-[92dvh] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky modal header: close control stays visible while content scrolls */}
        <div className="sticky top-0 z-40 flex h-14 shrink-0 items-center justify-between border-b border-white/10 bg-[#050505]/95 px-5 backdrop-blur sm:h-16 sm:px-7">
          <span className="text-[9px] font-semibold tracking-[0.28em] text-white/40">VAULT 13 / PRODUCT</span>
          <button
            type="button"
            onClick={() => setSelectedProduct(null)}
            aria-label="Хаах"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-white/[0.06] text-2xl leading-none text-white transition hover:border-[#d7bd8d] hover:bg-[#b58a3a] hover:text-black"
          >
            ×
          </button>
        </div>

        {/* Only this region scrolls; the page behind the modal is locked */}
        <div data-product-scroll key={selectedProduct.id ?? selectedProduct.name} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div className="grid grid-cols-1 md:grid-cols-[1.05fr_0.95fr]">
            <div className="min-w-0 bg-[#101010] md:sticky md:top-0 md:self-start">
              <Gallery name={selectedProduct.name} active={photos.includes(activeProductImage) ? activeProductImage : photos[0]} choose={setActiveProductImage} images={photos}/>
              {Array.isArray(selectedProduct.videos) && selectedProduct.videos.filter(Boolean).length > 0 && (
                <div className="space-y-3 bg-[#101010] p-3 sm:p-4">
                  {selectedProduct.videos.filter(Boolean).map((video: string, index: number) => (
                    <video key={`${video}-${index}`} src={video} controls playsInline preload="metadata" className="max-h-[420px] w-full bg-black" />
                  ))}
                </div>
              )}
            </div>

            <div className="flex min-w-0 flex-col px-5 pb-8 pt-7 sm:px-8 sm:pb-10 sm:pt-9 md:px-10 md:py-10">
              <div className="mb-6 flex items-center gap-3 pr-2">
                <span className="text-[10px] tracking-[0.3em] text-white/45">{selectedProduct.category}</span>
                <span className="h-px flex-1 bg-white/15" />
                <span className="text-[10px] tracking-[0.2em] text-white/45">V13</span>
              </div>

              <h2 className="max-w-xl break-words text-2xl font-semibold leading-tight tracking-[-0.04em] text-white sm:text-3xl lg:text-[2.5rem]">
                {selectedProduct.name}
              </h2>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#b99a63]/25 pb-6">
                <p className="text-2xl font-medium tracking-tight text-[#d8b76e] sm:text-3xl">
                  {formatPrice(isVariantProduct && selectedVariant ? String(selectedVariant.price ?? selectedProduct.price) : selectedProduct.price)}
                  <Sale before={selectedProduct.original_price} now={isVariantProduct ? selectedVariant?.price ?? selectedProduct.price : selectedProduct.price}/>
                </p>
                {(isVariantProduct ? selectedVariantPreorder : isPreorderProduct(selectedProduct)) ? (
                  <span className="inline-flex max-w-full items-center gap-2 rounded-full border border-[#f26a35]/15 bg-[#3a1e12] px-3 py-2 text-[9px] font-semibold tracking-[0.06em] text-[#ff713d] sm:px-4 sm:text-[10px]">
                    <span aria-hidden="true">◷</span><span>УРЬДЧИЛСАН ЗАХИАЛГА</span>
                  </span>
                ) : (isVariantProduct
                    ? selectedVariant?.sizes.some((item) => item.stock > 0)
                    : selectedProduct.stock > 0) ? (
                  <span className="inline-flex items-center gap-2 rounded-full border border-[#18b957]/15 bg-[#092b1b] px-4 py-2 text-[10px] font-semibold tracking-[0.08em] text-[#20c866]">
                    <span className="h-2 w-2 rounded-full bg-[#18c65b]" />БЭЛЭН
                  </span>
                ) : (
                  <span className="border border-red-400/30 px-3 py-2 text-[10px] tracking-[0.18em] text-red-300">SOLD OUT</span>
                )}
              </div>

              {selectedProduct.size_guide && <details className="mt-5 text-sm text-[#d7bd8d]">
                <summary className="cursor-pointer">Размерын хүснэгт</summary>
                <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-white/80"><tbody>
                  {selectedProduct.size_guide.split("\n").filter(Boolean).map((row,i)=><tr key={i} className="border-b border-white/15 first:bg-white/10">
                    {row.split("|").map((cell,j)=><td key={j} className="whitespace-nowrap p-2">{cell.trim()}</td>)}
                  </tr>)}
                </tbody></table></div>
              </details>}
              {isVariantProduct && selectedProduct.variants && (
                <div className="mt-6 space-y-5 border-b border-[#b99a63]/20 pb-6">
                  {selectedVariant?.color!==defaultColor && <div>
                    <p className="mb-3 text-xs font-semibold tracking-wider text-[#d7bd8d]">
                      ӨНГӨ СОНГОХ
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {selectedProduct.variants.map((variant, index) => (
                        <button
                          key={`${variant.color}-${index}`}
                          type="button"
                          onClick={() => {
                            setSelectedVariantIndex(index);
                            setSelectedSize("");
                            setActiveProductImage(variant.images?.[0] || selectedProduct.image);
                          }}
                          aria-pressed={selectedVariantIndex === index}
                          className={`border px-4 py-3 text-sm transition ${
                            selectedVariantIndex === index
                              ? "border-[#d7bd8d] bg-[#b99a63]/15 text-[#f0d9aa]"
                              : "border-white/20 text-white/70 hover:border-white/50"
                          }`}
                        >
                          {variant.color}
                        </button>
                      ))}
                    </div>
                  </div>}

                  {selectedVariant && !colorOnly(selectedVariant) && (
                    <>
                      <div>
                        <p className="mb-3 text-xs font-semibold tracking-wider text-[#d7bd8d]">
                          РАЗМЕР СОНГОХ
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {selectedVariant.sizes.map((item, index) => {
                            const unavailable =
                              !selectedVariantPreorder && item.stock <= 0;
                            return (
                              <button
                                key={`${item.size}-${index}`}
                                type="button"
                                disabled={unavailable}
                                onClick={() => setSelectedSize(item.size)}
                                aria-pressed={selectedSize === item.size}
                                className={`min-w-12 border px-4 py-3 text-sm transition ${
                                  selectedSize === item.size
                                    ? "border-[#d7bd8d] bg-[#b99a63]/20 text-[#f0d9aa]"
                                    : "border-white/20 text-white/75"
                                } disabled:cursor-not-allowed disabled:opacity-25 disabled:line-through`}
                              >
                                {item.size}
                              </button>
                            );
                          })}
                        </div>
                        {selectedVariantPreorder ? (
                          <p className="mt-3 text-xs text-amber-200">
                            Урьдчилсан захиалга — размер сонгох боломжтой.
                          </p>
                        ) : selectedSize ? (
                          <p className="mt-3 text-xs text-white/50">
                            Үлдэгдэл: {selectedSizeStock} ширхэг
                          </p>
                        ) : (
                          <p className="mt-3 text-xs text-white/40">
                            Үргэлжлүүлэхийн тулд размер сонгоно уу.
                          </p>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              <div className="mt-6 rounded-xl border border-[#b99a63]/25 bg-[#c9a45c]/[0.045] p-4 sm:mt-7 sm:p-5">
                <p className="text-[10px] font-semibold tracking-[0.2em] text-[#d7bd8d]">БҮТЭЭГДЭХҮҮНИЙ ТАЙЛБАР</p>
                <p className="mt-3 whitespace-pre-line text-sm leading-6 text-white/75">
  {selectedProduct.description?.trim() || "Одоогоор тайлбар оруулаагүй байна."}
</p>
              </div>

              <div className="mt-6 border-y border-[#b99a63]/20 py-4 sm:mt-7 sm:py-5">
                <div className="flex items-center justify-between gap-4 py-2">
                  <span className="text-xs text-white/45">Ангилал</span>
                  <span className="text-xs tracking-wider text-white/85">{selectedProduct.category}</span>
                </div>
                <div className="flex items-center justify-between gap-4 py-2">
                  <span className="text-xs text-white/45">Үлдэгдэл</span>
                  <span className="text-xs text-white/85">
                    {isPreorderProduct(selectedProduct)
                      ? "Захиалгаар"
                      : selectedProduct.stock > 0
                        ? `${selectedProduct.stock} ширхэг`
                        : "Дууссан"}
                  </span>
                </div>
                {store !== "culture" && isPreorderProduct(selectedProduct) && (
                  <div className="mt-4 rounded-xl border border-[#b99a63]/30 bg-[#b99a63]/[0.08] p-4">
                    <p className="text-[10px] font-bold tracking-[0.16em] text-[#d7bd8d]">УРЬДЧИЛСАН ЗАХИАЛГЫН НӨХЦӨЛ</p>
                    <p className="mt-2 text-sm leading-6 text-white/80">{preorderDescription}</p>
                  </div>
                )}
              </div>

              {store === "culture" && (
                <div className="mt-6 space-y-4 border border-[#6e2430]/60 bg-[#6e2430]/15 p-4 sm:p-5">
                  <div>
                    <p className="text-[10px] font-semibold tracking-[0.2em] text-[#d7bd8d]">УРЬДЧИЛСАН ЗАХИАЛГА</p>
                    <p className="mt-2 text-sm leading-6 text-white/80">{preorderDescription}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold tracking-[0.2em] text-[#d7bd8d]">ХҮРГЭЛТ</p>
                    <p className="mt-2 text-sm leading-6 text-white/80">{deliveryDescription}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold tracking-[0.2em] text-[#d7bd8d]">INSTAGRAM</p>
                    <a href="https://ig.me/m/vault_13_culture" className="mt-2 inline-block text-sm text-[#e6d5c3]">@vault_13_culture</a>
                  </div>
                </div>
              )}

              {store === "culture" && (
                <div className="mt-6">
                  <p className="mb-3 text-xs font-semibold tracking-wider text-[#d7bd8d]">ТОО ШИРХЭГ</p>
                  <div className="inline-flex items-center border border-white/20">
                    <button
                      type="button"
                      aria-label="Тоо хасах"
                      disabled={selectedQuantity <= 1 || cultureQuantityCap < 1}
                      onClick={() => setSelectedQuantity((current) => Math.max(1, current - 1))}
                      className="h-12 w-12 text-lg text-white/80 disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      −
                    </button>
                    <span className="min-w-12 text-center text-sm" aria-live="polite">{cultureQuantityCap < 1 ? 0 : selectedQuantity}</span>
                    <button
                      type="button"
                      aria-label="Тоо нэмэх"
                      disabled={cultureQuantityCap < 1 || selectedQuantity >= cultureQuantityCap}
                      onClick={() => setSelectedQuantity((current) => Math.min(cultureQuantityCap, current + 1))}
                      className="h-12 w-12 text-lg text-white/80 disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      +
                    </button>
                  </div>
                  {cultureQuantityCap < 1 ? (
                    <p className="mt-3 text-xs text-white/45">Энэ сонголтын үлдэгдэл сагсанд байна.</p>
                  ) : null}
                </div>
              )}

              <div className="mt-6 grid grid-cols-2 gap-2 border-t border-white/10 pt-5">
                <button
                  type="button"
                  disabled={
                    (isVariantProduct
                      ? !selectedSize || (!selectedVariantPreorder && selectedSizeStock <= 0)
                      : !isPreorderProduct(selectedProduct) && selectedProduct.stock <= 0) ||
                    (store === "culture" && cultureQuantityCap < 1)
                  }
                  onClick={addSelectedProductToCart}
                  className="vault-card-action w-full rounded-full border border-[#8e2a38] bg-[#6e2430] px-1 py-4 text-[10px] font-semibold tracking-wide sm:text-xs text-white transition hover:bg-[#8e2a38] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  САГСАНД НЭМЭХ
                </button>
                <button
                  type="button"
                  disabled={
                    (isVariantProduct
                      ? !selectedSize || (!selectedVariantPreorder && selectedSizeStock <= 0)
                      : !isPreorderProduct(selectedProduct) && selectedProduct.stock <= 0) ||
                    (store === "culture" && cultureQuantityCap < 1)
                  }
                  onClick={() => {
                    if (!addSelectedProductToCart()) return;
                    setCheckoutStep(1);
                    setCheckoutOpen(true);
                  }}
                  className="w-full rounded-full bg-[#b58a3a] px-1 py-4 text-[10px] font-semibold tracking-wide sm:text-xs text-[#100d08] transition hover:bg-[#c49b50] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  ХУДАЛДАН АВАХ
                </button>
              </div>

              {similar.length>0 && <section className="mt-7">
                <h3 className="mb-3 text-xs tracking-widest text-[#d7bd8d]">ТӨСТЭЙ БАРАА</h3>
                <div className="flex gap-3 overflow-x-auto">
                  {similar.map(p=><button key={p.id} className="w-28 shrink-0 text-left text-xs" onClick={()=>setSelectedProduct(p)}>
                    <img src={p.image} alt="" className="mb-2 aspect-square w-full rounded-xl object-cover"/>
                    <span className="line-clamp-2">{p.name}</span>
                    <span className="text-[#d7bd8d]">{formatPrice(p.price)}</span>
                  </button>)}
                </div>
              </section>}
              <p className="mt-5 text-center text-[9px] tracking-[0.2em] text-white/30">VAULT 13 — CURATED FOR MODERN LIFE</p>
            </div>
          </div>
        </div>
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
        <div key={index} className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex gap-4">
            <img
              src={item.image}
              alt={item.name}
              className="w-20 h-20 object-cover"
            />

            <div>
              <p className="font-semibold">{item.name}</p>
              {item.variantColor && item.variantColor!==defaultColor && (
                <p className="text-sm text-gray-400 mt-1">
                  Өнгө: {item.variantColor}
                </p>
              )}
              {item.variantSize && item.variantSize!==oneSize && (
                <p className="text-sm text-gray-400">
                  Размер: {item.variantSize}
                </p>
              )}
              <p className="text-gray-400 mt-1">{formatPrice(item.price)}</p>
              {cartLineQuantity(item.quantity) > 1 && (
                <p className="text-sm text-gray-400">
                  Тоо: {cartLineQuantity(item.quantity)} · {(cartUnitPrice(item.price) * cartLineQuantity(item.quantity)).toLocaleString()}₮
                </p>
              )}
              {isPreorderProduct(item) && (
                <p className="mt-2 text-sm text-gray-400">
                  УРЬДЧИЛСАН ЗАХИАЛГА<br />
                  {preorderDescription}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={qpayInvoiceId !== ""}
            aria-label={`${item.name} барааг сагснаас хасах`}
            onClick={() => {
              const updatedItems = cartItems.filter((_, itemIndex) => itemIndex !== index);
              setCartItems(updatedItems);
              setCart(updatedItems.reduce((sum, cartItem) => sum + cartLineQuantity(cartItem.quantity), 0));
            }}
            className="shrink-0 border border-red-400/60 px-3 py-1 text-sm font-semibold text-red-300 hover:border-red-400 hover:text-red-200 disabled:cursor-not-allowed disabled:opacity-40"
          >
            УСТГАХ
          </button>
        </div>
      ))}
    </div>
  )}
</div>
<div className="border-t border-white/10 pt-4 mt-4">
  <div className="flex justify-between font-bold">
    <span>НИЙТ</span>
 <span>
  {cartTotal(cartItems).toLocaleString()}₮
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
      type="tel" inputMode="numeric"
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

    const total = cartTotal(cartItems);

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
      const orderItems = cartItems.map((item) => {
        const matchedProduct = products.find(
          (product) => product.id && product.name === item.name
        );
        const productId = item.id ?? matchedProduct?.id;

        if (!productId) {
          throw new Error(`${item.name}: барааны ID олдсонгүй. Сагсаа шинэчилнэ үү.`);
        }

        return {
          id: productId,
          quantity: cartLineQuantity(item.quantity),
          ...(item.variantColor ? { variantColor: item.variantColor } : {}),
          ...(item.variantSize ? { variantSize: item.variantSize } : {}),
        };
      });

      const orderResponse = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName,
          customerPhone,
          customerAddress,
          items: orderItems,
        }),
      });

      const orderData = await orderResponse.json();

      if (!orderResponse.ok) {
        alert(orderData.error || "Захиалга үүсгэсэнгүй.");
        return;
      }

      setQpayOrderId(Number(orderData.orderId));
      setQpayCheckoutToken(orderData.checkoutToken);

      const response = await fetch("/api/qpay/invoice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: orderData.orderId,
          checkoutToken: orderData.checkoutToken,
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

      const total = cartTotal(cartItems);
      if (!qpayOrderId || !qpayCheckoutToken) {
        alert("Захиалгын баталгаажуулах мэдээлэл олдсонгүй. Дахин нэхэмжлэл үүсгэнэ үү.");
        return;
      }

      const paymentCheck = await fetch("/api/qpay/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoiceId: qpayInvoiceId,
          orderId: qpayOrderId,
          checkoutToken: qpayCheckoutToken,
        }),
      });
      const paymentData = await paymentCheck.json();

      if (
        !paymentCheck.ok ||
        !paymentData.paid ||
        Number(paymentData.paidAmount) < total
      ) {
        alert(paymentData.error || "Төлбөр бүрэн баталгаажаагүй байна. QPay төлбөрөө шалгана уу.");
        return;
      }

      alert(
        "Захиалга амжилттай бүртгэгдлээ.\n\n" +
          "Нэр: " + customerName + "\n" +
          "Утас: " + customerPhone + "\n" +
          "Хаяг: " + customerAddress + "\n" +
          "Төлбөрийн хэлбэр: " + paymentMethod + "\n" +
          "Нийт дүн: " + total.toLocaleString() + "₮" +
          (paymentData.inventoryIssue ? "\nАнхааруулга: барааны үлдэгдлийг шалгах шаардлагатай." : "")
      );

      setCheckoutOpen(false);
      const supabase = getBrowserSupabase();
      const { data: refreshedProducts } = supabase
        ? await supabase.from("products").select("*").order("id", { ascending: false })
        : { data: null };

      if (refreshedProducts) setProducts(refreshedProducts.filter(p=>!p.hidden) as Product[]);
      setCart(0);
      setCartItems([]);
      setQpayUrls([]);
      setQpayInvoiceId("");
      setQpayOrderId(null);
      setQpayCheckoutToken("");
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
