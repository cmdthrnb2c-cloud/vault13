"use client";
import Link from "next/link";
import { useState, useEffect, useRef } from "react";
import { listedSoldOut } from "@/lib/commerce";
import { getBrowserSupabase } from "@/lib/supabase-browser";
type Product = {
  name: string;
  category: string;
  price: string;
  stock: number;
  image: string;
  listing_status?: string | null;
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
const [products, setProducts] = useState(initialProducts);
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
return (
  
 <main className="min-h-screen bg-[#0a0a0a] text-white">
      {/* NAVBAR */}
      <nav className="fixed top-0 z-50 w-full border-b border-white/10 bg-[#0a0a0a]/95 backdrop-blur-md">
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-6">
          <div className="text-xl font-black tracking-[0.3em] md:text-2xl">
            VAULT 13
          </div>
          <button
            onClick={() => setCartOpen(true)}
            className="border border-white px-4 py-2 text-xs tracking-widest hover:bg-white hover:text-black"
          >
            CART ({cart})
          </button>
        </div>
      </nav>

      {/* STORE SELECTOR */}
      <section className="mx-auto grid min-h-screen max-w-7xl grid-cols-2 gap-3 px-3 pb-12 pt-28 sm:gap-6 sm:px-6">
        <Link
          href="/watches"
          className="group relative flex min-h-[55vh] flex-col justify-end overflow-hidden border border-white/10 bg-[#111] p-3 transition hover:border-[#c9ad72]/70 sm:min-h-[70vh] sm:p-8"
        >
          <div className="absolute inset-0 bg-[url('/products/hero-watch.jpg')] bg-cover bg-center opacity-60 transition duration-700 group-hover:scale-105" />
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/45 to-black/10" />
          <div className="relative">
            <p className="mb-2 text-[8px] tracking-[0.15em] text-[#d7bd8d] sm:text-xs sm:tracking-[0.3em]">
              01 / TIMEPIECES
            </p>
            <h2 className="text-2xl font-bold tracking-tight sm:text-5xl">
              WATCHES
            </h2>
            <p className="mt-2 text-[10px] leading-4 text-white/65 sm:mt-4 sm:max-w-xs sm:text-sm sm:leading-6">
              Цаг болон аксессуарын сонголт.
            </p>
            <span className="mt-4 inline-flex border border-[#c9ad72]/70 px-2 py-2 text-[8px] font-semibold tracking-wider text-[#d7bd8d] transition group-hover:bg-[#b58a3a] group-hover:text-black sm:mt-8 sm:px-6 sm:py-3 sm:text-[10px] sm:tracking-[0.2em]">
              ДЭЛГҮҮРТ ОРОХ ↗
            </span>
          </div>
        </Link>

        <Link
          href="/culture"
          className="group relative flex min-h-[55vh] flex-col justify-end overflow-hidden border border-white/10 bg-[#111] p-3 transition hover:border-[#c9ad72]/70 sm:min-h-[70vh] sm:p-8"
        >
          <div className="absolute inset-0 bg-[url('/products/hero-culture.jpg')] bg-cover bg-center opacity-60 transition duration-700 group-hover:scale-105" />
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/45 to-black/10" />
          <div className="relative">
            <p className="mb-2 text-[8px] tracking-[0.15em] text-[#d7bd8d] sm:text-xs sm:tracking-[0.3em]">
              02 / MUSIC · MERCH
            </p>
            <h2 className="text-2xl font-bold tracking-tight sm:text-5xl">
              CULTURE
            </h2>
            <p className="mt-2 text-[10px] leading-4 text-white/65 sm:mt-4 sm:max-w-xs sm:text-sm sm:leading-6">
              Хөгжим, band merch, hoodie, streetwear.
            </p>
            <span className="mt-4 inline-flex border border-[#c9ad72]/70 px-2 py-2 text-[8px] font-semibold tracking-wider text-[#d7bd8d] transition group-hover:bg-[#b58a3a] group-hover:text-black sm:mt-8 sm:px-6 sm:py-3 sm:text-[10px] sm:tracking-[0.2em]">
              ДЭЛГҮҮРТ ОРОХ ↗
            </span>
          </div>
        </Link>
      </section>

      {/* CATEGORIES */}
      <section className="border-y border-white/10 py-8">
        <div className="mx-auto flex max-w-7xl flex-wrap justify-center gap-10 px-6 text-xs tracking-[0.3em] text-gray-400">
      <button
  onClick={() => setSelectedCategory("WATCHES")}
  className={selectedCategory === "WATCHES" ? "text-white border-b border-white pb-2" : "text-gray-400"}
>
  ЦАГ
</button>

<button 
  onClick={() => setSelectedCategory("CLOTHES")} 
  className={selectedCategory === "CLOTHES" ? "text-white border-b border-white pb-2" : "text-gray-400"}
>
  ХУВЦАС
</button>
<button
  onClick={() => setSelectedCategory("SHOES")}
  className={selectedCategory === "SHOES" ? "text-white border-b border-white pb-2" : "text-gray-400 pb-2"}
>
  ГУТАЛ
</button>





<button
  onClick={() => setSelectedCategory("ACCESSORIES")}
  className={selectedCategory === "ACCESSORIES" ? "text-white border-b border-white pb-2" : "text-gray-400"}
>
  АКСЕССУАР
</button>
        </div>
      </section>

      {/* PRODUCTS */}
      <section id="shop" className="mx-auto max-w-7xl px-6 py-24">
        <div className="mb-12 flex items-end justify-between">
          <div>
            <p className="mb-3 text-xs tracking-[0.4em] text-gray-500">
              SELECTED COLLECTION
            </p>
            <h2 className="text-4xl font-bold">ШИНЭ БҮТЭЭГДЭХҮҮН</h2>
          </div>

          <span className="hidden text-sm text-gray-500 md:block">
            01 — 04
          </span>
        </div>        
       </section>   

    {/* BANNER */}
      <section className="border-y border-white/10 bg-zinc-950">
        <div className="mx-auto max-w-7xl px-6 py-24 text-center">
          <p className="text-xs tracking-[0.5em] text-gray-500">
            VAULT 13
          </p>

          <h2 className="mt-5 text-4xl font-black md:text-6xl">
            LESS NOISE.
            <br />
            MORE STYLE.
          </h2>

          <p className="mx-auto mt-6 max-w-lg text-gray-400">
            Quality products. Clean design. Straight to you.
          </p>
        </div>
      </section>

      {/* ABOUT */}
      <section id="about" className="mx-auto max-w-7xl px-6 py-24">
        <div className="grid gap-12 md:grid-cols-2">
          <div>
            <p className="text-xs tracking-[0.4em] text-gray-500">
              ABOUT VAULT 13
            </p>

            <h2 className="mt-5 text-4xl font-bold">
              CURATED FOR
              <br />
              MODERN LIFE.
            </h2>
          </div>

          <div className="text-gray-400 leading-8">
            <p>
              VAULT 13 нь өдөр тутмын хэрэглээнд тохирох premium
              бүтээгдэхүүнүүдийг сонгон хүргэдэг онлайн дэлгүүр.
            </p>

            <p className="mt-5">
              Бид цаг, хувцас, гутал болон аксессуаруудыг нэг дор
              цуглуулж, энгийн бөгөөд premium shopping experience
              бий болгохыг зорьдог.
            </p>
          </div>
        </div>
      </section>

      {/* FOOTER */}{/* PRODUCTS */}
<div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-8">
  {products
  .filter((product) => selectedCategory === "ALL" || product.category === selectedCategory)
.map((product, index) => (
    <div
      key={index}
      className="group cursor-pointer"
      onClick={() => setSelectedProduct(product)}
    >
    <div className="relative aspect-square bg-zinc-900 overflow-hidden rounded-2xl border border-white/30">
        <img
        
  src={product.image}
  alt={product.name}
  onClick={() => setSelectedProduct(product)}
  className="w-full h-full object-cover group-hover:scale-105 transition duration-500 cursor-pointer"
/><button
  onClick={(e) => {
    e.stopPropagation();
    setSelectedProduct(product);
  }}
  className="pointer-events-none absolute inset-0 m-auto h-12 w-40 bg-white text-black font-bold opacity-0 transition group-hover:pointer-events-auto group-hover:opacity-100"
>
  ДЭЛГЭРЭНГҮЙ
</button>
         
      </div>

      <div className="pt-5">
        <p className="text-xs tracking-widest text-gray-500">
          {product.category}
        </p>

        <h3 className="text-lg mt-2 font-semibold">
          {product.name}
        </h3>

<p className="text-gray-400 mt-2">
  ҮЛДЭГДЭЛ: {product.stock}
</p>

{product.stock > 0 && !listedSoldOut(product) ? (
  <button
   
onClick={(e) => {
  e.stopPropagation();

  setCart((prev) => prev + 1);
  setCartItems((prev) => [...prev, product]);

  if (typeof window !== "undefined" && typeof (window as any).fbq === "function") {
    (window as any).fbq("track", "AddToCart", {
      content_name: product.name,
      content_ids: [String(product.name)],
      content_type: "product",
    });
  }
}}

    className="w-full border border-white mt-5 py-3"
  >
    САГСАНД НЭМЭХ
  </button>
) : (
  <button
    disabled
    className="w-full bg-red-600 text-white mt-5 py-3 font-bold cursor-not-allowed"
  >
    SOLD OUT
  </button>
)}
      </div>
    </div>
  ))}
</div>
      <footer
        id="contact"
        className="border-t border-white/10 px-6 py-12"
      >
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-8 md:flex-row">
          <div>
            <div className="text-xl font-black tracking-[0.3em]">
              VAULT 13
            </div>

            <p className="mt-3 text-sm text-gray-500">
              ПРЕМИУМ ОНЛАЙН ДЭЛГҮҮР
            </p>
          </div>

          <div className="text-sm text-gray-500">
            <p>Ulaanbaatar, Mongolia</p>
            <p className="mt-2">Instagram: @vault13</p>
          </div>
        </div>

        <div className="mx-auto mt-12 max-w-7xl border-t border-white/10 pt-6 text-xs text-gray-600">
          © 2026 VAULT 13. All rights reserved.
        </div>
      </footer>
  {selectedProduct && (
  <div
    className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center p-4"
    onClick={() => setSelectedProduct(null)}
  >
    <div
      className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-zinc-950 border border-white/20 p-6"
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
        {selectedProduct.price}
      </p>

   <div className="mt-6 text-sm text-gray-400 leading-7">
  <p>Чанартай хийцтэй</p>
  <p>Усны хамгаалалттай</p>
  <p>Өдөр тутам хэрэглэхэд тохиромжтой</p>
</div>

      <button
        disabled={!selectedProduct || listedSoldOut(selectedProduct) || !(selectedProduct.stock > 0)}
onClick={() => {
  if (!selectedProduct || listedSoldOut(selectedProduct) || !(selectedProduct.stock > 0)) return;
  setCart((prev) => prev + 1);
  setCartItems((prev) => [...prev, selectedProduct]);
  setSelectedProduct(null);
  setCheckoutOpen(true);
}}
        className="w-full bg-white text-black mt-6 py-4 font-bold disabled:cursor-not-allowed disabled:bg-red-600 disabled:text-white"
      >
        {selectedProduct && (listedSoldOut(selectedProduct) || !(selectedProduct.stock > 0)) ? "SOLD OUT" : "ХУДАЛДАН АВАХ"}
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
