"use client";

import "./dashboard.css";
import { usePullDismiss } from "../TouchGallery";
import { colorOnly, defaultColor, oneSize, updateSizes } from "@/lib/product-options";

import { categories, categoryOptions, sizeCategory, toggleCategory } from "@/lib/product-categories";
import { SalesPanel, compressPhoto } from "./merchandising";
import { useRef, useState, useEffect } from "react";
import { normalizeAvailability, PREORDER_ORDER_STATUSES } from "@/lib/commerce";

type MetaInsight = {
  date_start?: string;
  date_stop?: string;
  spend?: string;
  impressions?: string;
  clicks?: string;
  ctr?: string;
  cpc?: string;
  cpm?: string;
};

type MetaAlert = {
  metric: "spend" | "ctr" | "cpc";
  direction: "above" | "below";
  actual: number;
  threshold: number;
  dateStart?: string;
  dateStop?: string;
};

type ProductVariant = {
  color: string;
  price?: number;
  images: string[];
  availability: "IN_STOCK" | "PREORDER";
  sizes: { size: string; stock: number }[];
};

const variantColors = [
  { value: "Black", label: "Хар", swatch: "#171717" },
  { value: "White", label: "Цагаан", swatch: "#f5f5f5" },
  { value: "Grey", label: "Саарал", swatch: "#737373" },
  { value: "Brown", label: "Бор", swatch: "#7c4a2d" },
  { value: "Beige", label: "Шаргал", swatch: "#c8b28a" },
  { value: "Cream", label: "Крем", swatch: "#eadfc9" },
  { value: "Navy", label: "Хар хөх", swatch: "#172554" },
  { value: "Blue", label: "Цэнхэр", swatch: "#2563eb" },
  { value: "Red", label: "Улаан", swatch: "#b91c1c" },
  { value: "Green", label: "Ногоон", swatch: "#15803d" },
  { value: "Pink", label: "Ягаан", swatch: "#db2777" },
  { value: "Purple", label: "Нил ягаан", swatch: "#7e22ce" },
  { value: "Yellow", label: "Шар", swatch: "#eab308" },
  { value: "Pattern", label: "Хээтэй", swatch: "linear-gradient(135deg,#b08968 50%,#292524 50%)" },
];

const clothingSizes = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"];
const footwearSizes = Array.from({ length: 10 }, (_, index) => String(index + 36));


type AdminProduct = {
  hidden?: boolean;
  original_price?: number | null;
  size_guide?: string | null;
  id: number;
  name: string;
  category: string;
  price: string | number;
  image: string;
  images?: string[];
  videos?: string[];
  store?: "watches" | "culture";
  stock: number;
  availability?: string | null;
  description?: string | null;
  variants?: ProductVariant[];
};

type AdminOrder = {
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
  items: Array<{
    id?: number;
    product_id?: number;
    name?: string;
    price?: number;
    quantity?: number;
  }>;
  total: number | string;
  created_at: string;
};

const formatInsightValue = (value?: string, fractionDigits = 0) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return "-";

  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(number);
};



const tabs = {products:"Бараа",orders:"Захиалга",media:"Зураг",reports:"Тайлан",meta:"Meta"} as const;
type Tab = keyof typeof tabs;
function scrollTop(position=0) {
  requestAnimationFrame(()=>document.querySelector("[data-admin-scroll]")?.scrollTo({top:position,behavior:"instant"}));
}

export default function AdminPage() {
  const previousTabs = useRef<Tab[]>([]);
  const positions = useRef<Record<string,number>>({});
  const [tab, setTab] = useState<Tab>("products");
  const [editor, setEditor] = useState(false);
  const [query,setQuery] = useState("");
  const [storeFilter,setStoreFilter] = useState("");
  const [orderFilter,setOrderFilter] = useState("");
  const [mediaKey,setMediaKey] = useState("culture_hero");
  const [dirty,setDirty] = useState(false);
  const [editorKey,setEditorKey] = useState(0);
  const [loggedIn, setLoggedIn] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [password, setPassword] = useState("");
  const [storefrontMedia, setStorefrontMedia] = useState<Record<string, string>>({});
  const [storefrontFiles, setStorefrontFiles] = useState<Record<string, File | null>>({});
  const [storefrontSaving, setStorefrontSaving] = useState<string | null>(null);
  const [storefrontMessage, setStorefrontMessage] = useState("");

  const pending = useRef(new Map<string, File>());
  const [costs, setCosts] = useState<{product_id:number;unit_cost:number}[]>([]);
  const clearImages = () => {
    pending.current.forEach((_, url) => URL.revokeObjectURL(url));
    pending.current.clear();
  };
  useEffect(() => () => clearImages(), []);
  const [productVideoFiles, setProductVideoFiles] = useState<File[]>([]);
  const [variantImageFiles, setVariantImageFiles] = useState<Record<number, File[]>>({});
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const [adminMessage, setAdminMessage] = useState("");
  const [productForm, setProductForm] = useState({
    name: "",
    store: "watches" as "watches" | "culture",
    category: "WATCHES",
    original_price: "", hidden: false, size_guide: "",
    price: "",
    stock: "0",
    availability: "IN_STOCK",
    description: "",
    image: "",
    images: [] as string[],
    videos: [] as string[],
    variants: [] as ProductVariant[],
  });
const [products, setProducts] = useState<AdminProduct[]>([]);
const [orders, setOrders] = useState<AdminOrder[]>([]);
const [orderSearch, setOrderSearch] = useState("");
const [orderDateFilter, setOrderDateFilter] = useState("");
const [metaInsights, setMetaInsights] = useState<MetaInsight[]>([]);
const [metaAlerts, setMetaAlerts] = useState<MetaAlert[]>([]);
const [metaAlertThresholdsConfigured, setMetaAlertThresholdsConfigured] = useState(false);
const [metaInsightsLoading, setMetaInsightsLoading] = useState(false);
const [metaInsightsError, setMetaInsightsError] = useState("");
const [metaInsightsRefreshCount, setMetaInsightsRefreshCount] = useState(0);
const [metaInsightsUpdatedAt, setMetaInsightsUpdatedAt] = useState<Date | null>(null);

const filteredOrders = orders.filter((order) => {
  const query = orderSearch.trim().toLowerCase();

  const matchesSearch =
    !query ||
    [order.id, order.customer_name, order.customer_phone].some(
      (value) => String(value ?? "").toLowerCase().includes(query)
    );

  const matchesDate =
    !orderDateFilter ||
    String(order.created_at ?? "").slice(0, 10) === orderDateFilter;

  return matchesSearch && matchesDate;
});

useEffect(() => {
 let cancelled = false;
 fetch("/api/admin/auth", { cache: "no-store" })
   .then(async (response) => {
     const result = await response.json();
     if (!cancelled) setLoggedIn(response.ok && result.authenticated === true);
   })
   .catch(() => {
     if (!cancelled) setAdminMessage("Админы нэвтрэлтийг шалгаж чадсангүй.");
   })
   .finally(() => {
     if (!cancelled) setAuthChecked(true);
   });

 return () => {
   cancelled = true;
 };
}, []);

useEffect(() => {
 if (!loggedIn) return;
 let cancelled = false;
 const loadAdminData = async () => {
   const [productsResponse, ordersResponse] = await Promise.all([
     fetch("/api/admin/products", { cache: "no-store" }),
     fetch("/api/admin/orders", { cache: "no-store" }),
   ]);
   const [productsResult, ordersResult] = await Promise.all([
     productsResponse.json(),
     ordersResponse.json(),
   ]);

   if (cancelled) return;
  if (!productsResponse.ok) {
  setAdminMessage(productsResult.error || "Бараа ачаалж чадсангүй.");
  return;
}

setProducts(productsResult.products ?? []);
setCosts(productsResult.costs ?? []);

if (!ordersResponse.ok) {
  setAdminMessage(ordersResult.error || "Захиалга ачаалж чадсангүй.");
  return;
}

setOrders(ordersResult.orders ?? []);
 };

 void loadAdminData().catch(() => {
   if (!cancelled) setAdminMessage("Админы мэдээлэл ачаалж чадсангүй.");
 });
 return () => {
   cancelled = true;
 };
}, [loggedIn]);


const storefrontImageItems = [
  { key: "watch_hero", label: "WATCHES HERO" },
  { key: "culture_hero", label: "CULTURE HERO" },
  { key: "culture_music_merch", label: "MUSIC & BAND MERCH" },
  { key: "culture_footwear", label: "FOOTWEAR" },
  { key: "culture_clothing", label: "CLOTHING" },
  { key: "culture_film_cinema", label: "FILM & CINEMA" },
  { key: "culture_music_vinyl", label: "MUSIC & VINYL" },
  { key: "culture_accessories", label: "ACCESSORIES" },
];

const saveStorefrontImage = async (key: string) => {
  const file = storefrontFiles[key];
  if (!file) {
    setStorefrontMessage("Эхлээд зураг сонгоно уу.");
    return;
  }

  setStorefrontSaving(key);
  setStorefrontMessage("");

  try {
    const uploaded = await uploadMediaFiles([file]);
    const response = await fetch("/api/storefront-media", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, url: uploaded[0] }),
    });
    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "Зургийг хадгалж чадсангүй.");
    }

    setStorefrontMedia((current) => ({ ...current, [key]: uploaded[0] }));
    setStorefrontFiles((current) => ({ ...current, [key]: null }));
    setStorefrontMessage("Зураг амжилттай хадгалагдлаа.");
  } catch (error) {
    setStorefrontMessage(error instanceof Error ? error.message : "Алдаа гарлаа.");
  } finally {
    setStorefrontSaving(null);
  }
};

useEffect(() => {
  if (!loggedIn) return;
  fetch("/api/storefront-media", { cache: "no-store" })
    .then(async (response) => {
      const result = await response.json();
      setStorefrontMedia(result.media ?? {});
    })
    .catch(() => setStorefrontMessage("Storefront зургуудыг ачаалж чадсангүй."));
}, [loggedIn]);

const resetProductForm = () => {
 setDirty(false);
 setEditorKey(key=>key+1);
 setSizeTarget("all");
 setEditingProductId(null);
 clearImages();
 setProductVideoFiles([]);
 setVariantImageFiles({});
 setProductForm({
   name: "",
   store: "watches",
   category: "WATCHES",
   original_price: "", hidden: false, size_guide: "",
   price: "",
   stock: "0",
   availability: "IN_STOCK",
   description: "",
   image: "",
   images: [],
   videos: [],
   variants: [],
 });
};

const editProduct = (product: AdminProduct) => {
 setDirty(false);
 setEditorKey(key=>key+1);
 setSizeTarget("all");
 setEditingProductId(Number(product.id));
 clearImages();
 setProductVideoFiles([]);
 setVariantImageFiles({});
 const existingImages = Array.isArray(product.images) && product.images.length
   ? product.images
   : product.image ? [product.image] : [];
 setProductForm({
   name: String(product.name ?? ""),
   store: product.store === "culture" ? "culture" : "watches",
   category: String(product.category ?? "WATCHES"),
   original_price: String(product.original_price ?? ""), hidden: !!product.hidden, size_guide: product.size_guide ?? "",
   price: String(product.price ?? ""),
   stock: String(product.stock ?? 0),
   availability: normalizeAvailability(product.availability),
   description: String(product.description ?? ""),
   image: String(product.image ?? existingImages[0] ?? ""),
   images: existingImages,
   videos: Array.isArray(product.videos) ? product.videos : [],
   variants: Array.isArray(product.variants) ? product.variants : [],
 });
};

const uploadMediaFiles = async (files: File[]) => {
 const uploaded: string[] = [];
 for (const file of files) {
   const formData = new FormData();
   formData.append("file", await compressPhoto(file));
   const response = await fetch("/api/admin/upload", {
     method: "POST",
     body: formData,
   });
   const result = await response.json();
   if (!response.ok || !result.url) {
     throw new Error(result.error || `Файл upload хийхэд алдаа гарлаа: ${file.name}`);
   }
   uploaded.push(String(result.url));
 }
 return uploaded;
};

const [sizeTarget,setSizeTarget] = useState("all");
const footwear = sizeCategory(productForm.category)==="FOOTWEAR";
const choices = footwear ? footwearSizes : clothingSizes;
const usesVariants = Boolean(sizeCategory(productForm.category) && productForm.variants.length);
const sizesOnly = productForm.variants.length===1 && productForm.variants[0].color===defaultColor;
const selectedRows = productForm.variants.filter((_,i)=>sizeTarget==="all" || String(i)===sizeTarget);
const availability = productForm.availability==="PREORDER" ? "PREORDER" : "IN_STOCK";
const makeVariant=(color:string):ProductVariant=>({
  color, images:[], availability, sizes:[{size:oneSize,stock:productForm.variants.length?0:Number(productForm.stock)}]
});
const changeSizes=(options:string[],remove=false)=>{
  const current=productForm.variants.length ? productForm.variants : [makeVariant(defaultColor)];
  const variants=current.map((variant,i)=>{
    if(sizeTarget!=="all" && String(i)!==sizeTarget)return variant;
    return {...variant,sizes:updateSizes(variant.sizes,options,remove)};
  });
  setProductForm({...productForm,variants:variants.length===1 && variants[0].color===defaultColor && colorOnly(variants[0])?[]:variants});
};
const addColor=()=>{
  const color = variantColors.find(c=>!productForm.variants.some(v=>v.color===c.value))?.value ?? "Custom";
  const first = productForm.variants[0];
  const variants = sizesOnly ? [{...first,color}] : [...productForm.variants,{
    ...makeVariant(color),sizes:first ? first.sizes.map(row=>({...row,stock:0})) : makeVariant(color).sizes
  }];
  setProductForm({...productForm,variants});
  setSizeTarget("all");
};
const saveProduct = async () => {
 if (!productForm.category) {
   setAdminMessage("Дор хаяж нэг ангилал сонгоно уу.");
   return;
 }
 setAdminMessage("");
 if (!productForm.name.trim() || !productForm.price) {
   setAdminMessage("Барааны нэр болон үнийг оруулна уу.");
   return;
 }

 setIsSavingProduct(true);
 try {
   if (usesVariants && (productForm.variants.some(v=>!v.color.trim() || v.color==="Custom" || (!sizesOnly && v.color.trim()===defaultColor) || !v.sizes.length || v.sizes.some(row=>!row.size.trim())) ||
       new Set(productForm.variants.map(v=>v.color.trim().toLowerCase())).size !== productForm.variants.length)) {
     throw new Error("Өнгөний нэр хоосон эсвэл давхардсан байна.");
   }
   if (productForm.original_price && Number(productForm.original_price) <= Number(productForm.price.replace(/[^0-9]/g, ""))) {
     throw new Error("Хуучин үнэ одоогийн үнээс өндөр байх ёстой.");
   }
   if ((productForm.images?.length ?? 0) > 12) {
     throw new Error("Нэг бараанд хамгийн ихдээ 12 зураг оруулна уу.");
   }
   if (productVideoFiles.length + (productForm.videos?.length ?? 0) > 5) {
     throw new Error("Нэг бараанд хамгийн ихдээ 5 видео оруулна уу.");
   }
   const images: string[] = [];
   for (const url of productForm.images) {
     const file = pending.current.get(url);
     if (!file && url.startsWith("blob:")) throw new Error("Зургаа дахин сонгоно уу.");
     images.push(file ? (await uploadMediaFiles([file]))[0] : url);
   }
   const uploadedVideos = await uploadMediaFiles(productVideoFiles);
   const videos = [...(Array.isArray(productForm.videos) ? productForm.videos : []), ...uploadedVideos];
   const image = images[0] || productForm.image.trim();

   const variants = await Promise.all(
     (productForm.variants ?? []).map(async (variant, index) => {
       const files = variantImageFiles[index] ?? [];
       if (variant.images.length + files.length > 12) {
         throw new Error(`${variant.color || `Өнгө ${index + 1}`} өнгөнд хамгийн ихдээ 12 зураг оруулна уу.`);
       }
       const uploadedVariantImages = await uploadMediaFiles(files);
       return {
         ...variant,
         color:variant.color.trim(),
         images: [...variant.images, ...uploadedVariantImages],
       };
     })
   );

   if (!image) {
     throw new Error("Дор хаяж нэг зураг эсвэл зургийн URL оруулна уу.");
   }

   const response = await fetch("/api/admin/products", {
     method: editingProductId === null ? "POST" : "PATCH",
     headers: { "Content-Type": "application/json" },
     body: JSON.stringify({
       id: editingProductId,
       name: productForm.name.trim(),
       store: productForm.store,
       category: productForm.category,
       original_price: productForm.original_price ? Number(productForm.original_price) : null,
       hidden: productForm.hidden,
       size_guide: productForm.size_guide.trim() || null,
       price: Number(productForm.price.replace(/[^\d]/g, "")),
       stock: usesVariants ? variants.reduce((total,v)=>total+(v.availability==="PREORDER"?0:v.sizes.reduce((sum,row)=>sum+row.stock,0)),0) : Number(productForm.stock),
       availability: productForm.availability,
       description: productForm.description,
       image,
       images,
       videos,
       ...(sizeCategory(productForm.category)
         ? { variants }
         : {}),
     }),
   });
   const result = await response.json();
   if (!response.ok) throw new Error(result.error || "Бараа хадгалж чадсангүй.");

   setProducts((current) => editingProductId === null
     ? [...current, result.product]
     : current.map((item) => item.id === result.product.id ? result.product : item));
   resetProductForm();
   setEditor(false);
   if(editingProductId===null){setQuery("");setStoreFilter("");scrollTop();}
   else scrollTop(positions.current.products);
   setAdminMessage("Барааны мэдээлэл амжилттай хадгалагдлаа.");
 } catch (error) {
   setAdminMessage(error instanceof Error ? error.message : "Бараа хадгалж чадсангүй.");
 } finally {
   setIsSavingProduct(false);
 }
};

const deleteProduct = async () => {
 if (editingProductId === null) {
   setAdminMessage("Устгах барааг эхлээд сонгоно уу.");
   return;
 }
 const product = products.find((item) => Number(item.id) === editingProductId);
 if (!product || !confirm(`"${product.name}" барааг устгах уу?`)) return;

 const response = await fetch("/api/admin/products", {
   method: "DELETE",
   headers: { "Content-Type": "application/json" },
   body: JSON.stringify({ id: editingProductId }),
 });
 const result = await response.json();
 if (!response.ok) {
   setAdminMessage(result.error || "Бараа устгаж чадсангүй.");
   return;
 }
 setProducts((current) => current.filter((item) => Number(item.id) !== editingProductId));
 resetProductForm();
 setEditor(false);scrollTop();
 setAdminMessage("Бараа амжилттай устгагдлаа.");
};
useEffect(() => {
  if (!loggedIn || tab !== "meta") return;

  let cancelled = false;

  const fetchMetaInsights = async () => {
    setMetaInsightsLoading(true);
    setMetaInsightsError("");

    try {
      const response = await fetch("/api/meta-insights", { cache: "no-store" });
      const result = (await response.json()) as {
        ok: boolean;
        error?: string;
        insights?: MetaInsight[];
        alerts?: MetaAlert[];
        thresholdsConfigured?: boolean;
      };

      if (!response.ok || !result.ok) {
        throw new Error(result.error || "Meta Ads report could not be loaded.");
      }

      if (!cancelled) {
        setMetaInsights(result.insights ?? []);
        setMetaAlerts(result.alerts ?? []);
        setMetaAlertThresholdsConfigured(result.thresholdsConfigured ?? false);
        setMetaInsightsUpdatedAt(new Date());
      }
    } catch (error) {
      if (!cancelled) {
        setMetaInsightsError(
          error instanceof Error ? error.message : "Meta Ads report could not be loaded."
        );
      }
    } finally {
      if (!cancelled) setMetaInsightsLoading(false);
    }
  };

  void fetchMetaInsights();
  return () => {
    cancelled = true;
  };
}, [loggedIn, metaInsightsRefreshCount, tab]);

const latestMetaInsight = metaInsights[0];
const metaInsightsDateRange = latestMetaInsight?.date_start && latestMetaInsight.date_stop
  ? `${latestMetaInsight.date_start} to ${latestMetaInsight.date_stop}`
  : "Meta last 7 days";
const metaPerformanceSummary = latestMetaInsight
  ? `The account delivered ${formatInsightValue(latestMetaInsight.impressions)} impressions and ${formatInsightValue(latestMetaInsight.clicks)} clicks at ${formatInsightValue(latestMetaInsight.ctr, 2)}% CTR. Spend was ${formatInsightValue(latestMetaInsight.spend, 2)}, with ${formatInsightValue(latestMetaInsight.cpc, 2)} average CPC and ${formatInsightValue(latestMetaInsight.cpm, 2)} CPM.`
  : "No account insights are available for this reporting period.";

  const currentView = tab==="products" && editor ? "editor" : tab;
  const rememberPosition = () => {
    positions.current[currentView]=document.querySelector("[data-admin-scroll]")?.scrollTop ?? 0;
  };
  const switchTab = (next:Tab,back=false) => {
    if(next===tab){scrollTop();return;}
    rememberPosition();
    if(next==="products") previousTabs.current=[];
    else if(!back) previousTabs.current=[...previousTabs.current.slice(-19),tab];
    setTab(next);
    scrollTop(positions.current[next==="products" && editor?"editor":next]);
  };
  const leaveEditor=()=>{
    if(isSavingProduct)return;
    rememberPosition();
    if(!dirty) resetProductForm();
    setAdminMessage("");setEditor(false);scrollTop(positions.current.products);
  };
  const goBack=()=>{
    if(tab==="products")leaveEditor();
    else switchTab(previousTabs.current.pop() ?? "products",true);
  };
  const attachBack=usePullDismiss(goBack);
  const resumeDraft=()=>{
    rememberPosition();
    setEditor(true);setAdminMessage("");scrollTop(positions.current.editor);
  };
  useEffect(()=>{
    if(!loggedIn || !dirty)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=true;};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[loggedIn,dirty]);

if (!loggedIn) {
  return (
    <main className="min-h-screen bg-black text-white p-8">
      <div className="max-w-md mx-auto">
        <h1 className="text-3xl font-bold mb-6">
          VAULT 13 ADMIN
        </h1>
        {!authChecked ? (
          <p className="text-gray-400">Нэвтрэлтийг шалгаж байна...</p>
        ) : (
          <>
        <p className="text-gray-400 mb-4">
          ADMIN PANEL
        </p>

        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Нууц үг"
          className="w-full border border-white bg-black p-4 mb-4"
        />

        <button
          onClick={async () => {
            setAdminMessage("");
            const response = await fetch("/api/admin/auth", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ password }),
            });
            const result = await response.json();
            if (!response.ok) {
              setAdminMessage(result.error || "Нэвтрэхэд алдаа гарлаа.");
              return;
            }
            setPassword("");
            setLoggedIn(true);
          }}
          className="w-full border border-white py-4"
        >
          НЭВТРЭХ
        </button>
          </>
        )}
        {adminMessage && <p className="mt-4 text-amber-300" role="alert">{adminMessage}</p>}
      </div>
    </main>
  );
}

  const catalog = products.filter(product=>
    (!storeFilter || (storeFilter==="hidden" ? product.hidden : product.store===storeFilter)) &&
    [product.name,product.category.replaceAll("_"," "),String(product.id)].some(value=>value.toLowerCase().includes(query.trim().toLowerCase()))
  ).sort((a,b)=>Number(b.id)-Number(a.id));
  const shownOrders = filteredOrders.filter(o=>!orderFilter || o.order_status===orderFilter ||
    (orderFilter==="paid" && o.payment_status==="PAID") ||
    (orderFilter==="review" && (o.is_overdue || o.inventory_issue)));
  const openEditor=(item?:AdminProduct)=>{
    if(dirty && item && item.id===editingProductId){resumeDraft();return;}
    if(dirty && !confirm("Одоогийн нооргийг орхиод өөр бараа нээх үү?")) return;
    rememberPosition();
    if(item) editProduct(item);
    else {
      resetProductForm();
      if(storeFilter==="culture") setProductForm(current=>({...current,store:"culture",category:"MUSIC_MERCH"}));
    }
    setEditor(true);setAdminMessage("");scrollTop();
  };
  return (
    <div className="h-dvh overflow-hidden bg-black">
    <main className="v13-admin" data-admin-scroll ref={currentView!=="products" && !isSavingProduct ? attachBack : null}>
      <div className="max-w-5xl mx-auto">
       <header className="flex items-center justify-between pt-4 pb-2">
        <h1 className="text-sm font-semibold tracking-[0.18em]">VAULT 13 <span className="ml-2 text-[10px] text-[#d7bd8d]">ADMIN</span></h1>
        <button
          type="button"
          onClick={async () => {
            if(dirty && !confirm("Гарвал хадгалаагүй ноорог устна. Гарах уу?"))return;
            await fetch("/api/admin/auth", { method: "DELETE" });
            previousTabs.current=[];positions.current={};
            resetProductForm();setEditor(false);setTab("products");setCosts([]);setAdminMessage("");
            setLoggedIn(false);
            setProducts([]);
            setOrders([]);
          }}
          className="px-2 py-2 text-xs text-white/60"
        >
          ГАРАХ
        </button>

       </header>
       <div className="bar">
        <nav aria-label="Админы хэсгүүд" className="tabs">
         {(Object.keys(tabs) as Tab[]).map(key=>
          <button key={key} type="button" aria-pressed={tab===key} onClick={()=>switchTab(key)}>
            {tabs[key]}{key==="products" && dirty ? " •" : ""}
          </button>)}
        </nav>
        {tab!=="products" && <button type="button" className="mt-2 py-1 pr-4 text-sm text-white/70" onClick={goBack}>← Буцах</button>}
        {tab==="products" && editor && <div className="mt-3 flex items-center justify-between gap-2">
          <button disabled={isSavingProduct} onClick={leaveEditor} className="py-2 pr-2 text-sm text-white/70">← Жагсаалт</button>
          <button className="gold disabled:opacity-60" disabled={isSavingProduct} onClick={()=>void saveProduct()}>
            {isSavingProduct?"Хадгалж байна…":editingProductId===null?"Бараа нэмэх":"Хадгалах"}
          </button>
        </div>}
        {adminMessage && <p className="status" role="status">{adminMessage}</p>}
       </div>
       <section hidden={tab!=="media"} className="panel mt-4">
        <h2 className="text-lg font-semibold">Нүүр ба ангиллын зураг</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className="space-y-2 text-sm text-white/70"><span>Солих зураг</span>
            <select value={mediaKey} onChange={e=>{setMediaKey(e.target.value);setStorefrontMessage("")}}>
              {storefrontImageItems.map(item=><option key={item.key} value={item.key}>{item.label}</option>)}
            </select>
          </label>
          {storefrontImageItems.map(item=>(
          <div key={item.key} hidden={mediaKey!==item.key} className="min-w-0">
        <p className="mb-3 text-xs font-semibold tracking-wider">{item.label}</p>
        {storefrontMedia[item.key] ? (
          <img
            src={storefrontMedia[item.key]}
            alt={item.label}
            className="mb-3 h-44 w-full rounded-xl bg-black object-contain"
          />
        ) : (
          <div className="mb-3 flex h-36 items-center justify-center bg-white/5 text-xs text-gray-500">
            Зураг тохируулаагүй
          </div>
        )}
        <input
          type="file"
          accept="image/*"
          onChange={(event) =>
            setStorefrontFiles((current) => ({
              ...current,
              [item.key]: event.target.files?.[0] ?? null,
            }))
          }
          className="w-full text-xs text-gray-400 file:mr-2 file:border-0 file:bg-white file:px-3 file:py-2 file:text-black"
        />
        <button
          type="button"
          onClick={() => void saveStorefrontImage(item.key)}
          disabled={!storefrontFiles[item.key] || storefrontSaving === item.key}
          className="mt-3 w-full border border-white/30 px-3 py-2 text-xs font-semibold disabled:opacity-40"
        >
          {storefrontSaving === item.key ? "Хадгалж байна…" : "Зураг хадгалах"}
        </button>
      </div>
    ))}
  </div>
  {storefrontMessage && (
    <p className="mt-4 text-sm text-amber-300" role="status">{storefrontMessage}</p>
  )}
</section>

<section hidden={tab!=="meta"} aria-labelledby="meta-insights-title" className="panel mt-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-xs tracking-[0.2em] text-gray-500">META ADS</p>
              <h2 id="meta-insights-title" className="mt-2 text-xl font-bold">
                Account performance
              </h2>
              <p className="mt-2 text-sm text-gray-400">
                Reporting period: {metaInsightsDateRange}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMetaInsightsRefreshCount((count) => count + 1)}
              disabled={metaInsightsLoading}
              className="inline-flex min-h-11 items-center justify-center gap-2 border border-white/30 px-4 text-sm font-semibold transition hover:bg-white hover:text-black disabled:cursor-wait disabled:opacity-50"
              aria-label="Refresh Meta Ads insights"
            >
              <span aria-hidden="true">↻</span>
              {metaInsightsLoading ? "Refreshing..." : "Refresh"}
            </button>
          </div>

          {metaInsightsError ? (
            <div className="mt-6 flex flex-col gap-3 border-l-2 border-red-400 pl-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-red-300" role="alert">{metaInsightsError}</p>
              <button
                type="button"
                onClick={() => setMetaInsightsRefreshCount((count) => count + 1)}
                className="self-start text-sm underline underline-offset-4 hover:text-white sm:self-auto"
              >
                Try again
              </button>
            </div>
          ) : metaInsightsLoading && metaInsights.length === 0 ? (
            <p className="mt-6 text-sm text-gray-400" role="status">
              Loading Meta Ads insights...
            </p>
          ) : (
            <>
              <div className="mt-6 grid grid-cols-2 gap-px border border-white/10 bg-white/10 sm:grid-cols-3">
                {[
                  { label: "Spend", value: formatInsightValue(latestMetaInsight?.spend, 2) },
                  { label: "Impressions", value: formatInsightValue(latestMetaInsight?.impressions) },
                  { label: "Clicks", value: formatInsightValue(latestMetaInsight?.clicks) },
                  { label: "CTR", value: `${formatInsightValue(latestMetaInsight?.ctr, 2)}%` },
                  { label: "CPC", value: formatInsightValue(latestMetaInsight?.cpc, 2) },
                  { label: "CPM", value: formatInsightValue(latestMetaInsight?.cpm, 2) },
                ].map((metric) => (
                  <div key={metric.label} className="min-w-0 bg-black p-4 sm:p-5">
                    <p className="text-xs uppercase tracking-[0.15em] text-gray-500">
                      {metric.label}
                    </p>
                    <p className="mt-3 break-words text-xl font-semibold tabular-nums sm:text-2xl">
                      {metric.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="mt-5 border-t border-white/10 pt-4">
                <p className="text-xs uppercase tracking-[0.15em] text-gray-500">
                  Performance summary
                </p>
                <p className="mt-2 max-w-4xl text-sm leading-6 text-gray-300">
                  {metaInsightsLoading ? "Refreshing report... " : ""}
                  {metaPerformanceSummary}
                </p>
              </div>
              <div className="mt-5 border-t border-white/10 pt-4">
                <p className="text-xs uppercase tracking-[0.15em] text-gray-500">
                  Threshold alerts
                </p>
                {!metaAlertThresholdsConfigured ? (
                  <p className="mt-2 text-sm text-gray-500">
                    Set META_ALERT_MAX_SPEND, META_ALERT_MIN_CTR, or META_ALERT_MAX_CPC in Vercel to enable alerts.
                  </p>
                ) : metaAlerts.length === 0 ? (
                  <p className="mt-2 text-sm text-emerald-300">
                    No configured thresholds were breached.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2" aria-live="polite">
                    {metaAlerts.map((alert, index) => (
                      <li
                        key={`${alert.metric}-${alert.dateStart ?? "period"}-${index}`}
                        className="border-l-2 border-amber-400 pl-3 text-sm text-amber-200"
                      >
                        {alert.metric.toUpperCase()} is {alert.direction} its threshold
                        ({formatInsightValue(String(alert.actual), 2)} vs {formatInsightValue(String(alert.threshold), 2)})
                        {alert.dateStart && alert.dateStop
                          ? ` for ${alert.dateStart} to ${alert.dateStop}`
                          : ""}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {metaInsightsUpdatedAt && (
                <p className="mt-3 text-xs text-gray-600" aria-live="polite">
                  Updated {metaInsightsUpdatedAt.toLocaleTimeString()}
                </p>
              )}
            </>
          )}
        </section>

        <section hidden={tab!=="products" || editor} className="mt-5">
          <div className="flex items-center justify-between gap-2">
           <h2 className="text-xl font-semibold">Бараа <span className="text-sm font-normal text-white/45">{catalog.length}</span></h2>
           <button className="gold" onClick={()=>openEditor()}>＋ Шинэ бараа</button>
          </div>
          {dirty && <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#d7bd8d]/25 bg-[#d7bd8d]/5 p-3">
            <button className="min-w-0 flex-1 text-left text-sm text-[#d7bd8d]" onClick={resumeDraft}>
              Ноорог үргэлжлүүлэх →
              <span className="block truncate text-xs text-white/65">{productForm.name || "Шинэ бараа"}</span>
            </button>
            <button className="p-2 text-xs text-white/60" onClick={()=>{if(confirm("Хадгалаагүй нооргийг арилгах уу?"))resetProductForm()}}>Арилгах</button>
          </div>}
          <div className="my-4 grid grid-cols-[minmax(0,1fr)_minmax(104px,28%)] gap-2">
            <input type="search" aria-label="Бараа хайх" placeholder="Нэр, ангилал, ID" value={query} onChange={e=>setQuery(e.target.value)}/>
            <select aria-label="Дэлгүүрээр шүүх" value={storeFilter} onChange={e=>setStoreFilter(e.target.value)}>
              <option value="">Бүгд</option><option value="culture">Culture</option><option value="watches">Watches</option><option value="hidden">Нуусан</option>
            </select>
          </div>
          <div className="grid grid-cols-3 gap-x-2 gap-y-5 sm:gap-4">
            {catalog.map(item=><button className="min-w-0 text-left group" key={item.id} onClick={()=>openEditor(item)}>
              <span className="relative block aspect-square overflow-hidden rounded-xl bg-white ring-1 ring-white/10 group-hover:ring-[#d7bd8d]">
                <img src={item.image} alt="" loading="lazy" className="h-full w-full object-contain"/>
                {item.hidden && <span className="absolute bottom-1 left-1 rounded-md bg-black/75 px-1.5 py-1 text-[10px] text-white">Нуусан</span>}
              </span>
              <span className="mt-2 line-clamp-2 min-h-8 break-words text-xs leading-4 sm:text-sm">{item.name}</span>
              <span className="mt-1 block truncate text-xs font-medium text-[#dec59a] sm:text-sm">{Number(String(item.price).replace(/[^0-9.]/g,"")).toLocaleString("en-US")}₮</span>
            </button>)}
            {!catalog.length && <p className="col-span-3 py-10 text-center text-sm text-white/60">Бараа олдсонгүй</p>}
          </div>
        </section>
        <section hidden={tab!=="products" || !editor} className="panel mt-4" key={editorKey}
          onChangeCapture={()=>{setDirty(true);setAdminMessage("")}} onClickCapture={e=>{if((e.target as Element).closest("button"))setDirty(true)}}
          onDropCapture={()=>setDirty(true)}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">{editingProductId===null?"Шинэ бараа":"Бараа засах · #"+editingProductId}</h2>
            {editingProductId !== null && <button type="button" className="border border-[#d7bd8d]/40 px-3 py-2 text-sm text-[#d7bd8d]" onClick={() => {
              setEditingProductId(null);
              setProductForm(current => ({ ...current, name: current.name + " (хуулбар)", hidden: true, stock: "0",
                variants: current.variants.map(v => ({...v, sizes:v.sizes.map(size => ({...size, stock:0}))})) }));
              setAdminMessage("Хуулбар бэлэн. Үлдэгдэл, харагдацаа шалгаад хадгална уу.");
            }}>Хуулбарлах</button>}
          </div>

          {editingProductId===null && !productForm.variants.length && <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="sr-only">Түргэн сонголт</span>
            {[["Цаг","WATCHES"],["Хувцас","CLOTHING"],["Гутал","FOOTWEAR"],["Мерч","MUSIC_MERCH"]].map(([label,category])=>
              <button key={category} className="border border-white/15 px-3 py-2 text-xs aria-pressed:border-[#d7bd8d] aria-pressed:text-[#d7bd8d]" aria-pressed={productForm.category===category} onClick={()=>setProductForm(current=>({...current,store:category==="WATCHES"?"watches":"culture",category}))}>{label}</button>)}
          </div>}
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <label className="space-y-2 text-sm text-gray-300">
              <span>Барааны нэр</span>
              <input value={productForm.name} onChange={(event) => setProductForm({ ...productForm, name: event.target.value })} className="w-full border border-white/20 bg-black p-3" />
            </label>
            <label className="space-y-2 text-sm text-gray-300">
              <span>Үнэ (₮)</span>
              <input type="number" inputMode="numeric" pattern="[0-9]*" min="1" value={productForm.price.replace(/[^\d]/g, "")} onChange={(event) => setProductForm({ ...productForm, price: event.target.value })} className="w-full border border-white/20 bg-black p-3" />
            </label>
            <label className="space-y-2 text-sm text-gray-300">
              <span>Дэлгүүр</span>
              <select value={productForm.store} onChange={(event) => setProductForm({
                ...productForm,
                store: event.target.value as "watches" | "culture",
                category: event.target.value === "culture" ? "MUSIC_MERCH" : "WATCHES",
              })} className="w-full border border-white/20 bg-black p-3">
                <option value="watches">WATCHES</option>
                <option value="culture">CULTURE</option>
              </select>
            </label>
            <fieldset className="min-w-0 space-y-2 text-sm text-gray-300">
              <legend>Ангилал · {categories(productForm.category).length}/3</legend>
              <div className="flex flex-wrap gap-2">
                {categoryOptions[productForm.store === "culture" ? "culture" : "watches"].map(option => {
                  const selected = categories(productForm.category);
                  const checked = selected.includes(option);
                  return (
                    <label key={option} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs has-[:disabled]:opacity-50 ${checked ? "border-[#d7bd8d] text-[#d7bd8d]" : "border-white/20"}`}>
                      <input type="checkbox" checked={checked}
                        disabled={!checked && selected.length >= 3}
                        onChange={() => setProductForm(current => ({
                          ...current, category: toggleCategory(current.category, option),
                        }))} />
                      {option === "WATCHES" ? "ЦАГ" : option.replaceAll("_", " ")}
                    </label>
                  );
                })}
              </div>
              <p className="text-xs text-gray-400">1–3 ангилал сонгоно уу.</p>
            </fieldset>
            <label className="space-y-2 text-sm text-gray-300">
              <span>Нийлүүлэлт</span>
              <select value={productForm.availability} onChange={(event) => setProductForm({ ...productForm, availability: event.target.value, variants:productForm.variants.map(v=>({...v,availability:event.target.value as ProductVariant["availability"]})) })} className="w-full border border-white/20 bg-black p-3">
                <option value="IN_STOCK">Бэлэн байгаа</option>
                <option value="PREORDER">Урьдчилсан захиалга</option>
              </select>
            </label>
            {productForm.availability === "IN_STOCK" ? usesVariants ? null : (
              <label className="space-y-2 text-sm text-gray-300">
                <span>Үлдэгдэл</span>
                <input type="number" inputMode="numeric" pattern="[0-9]*" min="0" step="1" value={productForm.stock} onFocus={e=>e.target.select()} onChange={(event) => setProductForm({ ...productForm, stock: event.target.value })} className="w-full border border-white/20 bg-black p-3" />
              </label>
            ) : (
              <p className="self-end border border-amber-300/30 p-3 text-sm text-amber-200">
                Урьдчилсан захиалга 6–9 хоногт ирнэ. Барааны биет үлдэгдлээс хасахгүй.
              </p>
            )}
            <div className="space-y-3 text-sm text-gray-300 md:col-span-2">
              <label className="block space-y-2">
                <span>Барааны зураг</span>
                <input type="file" accept="image/*" multiple onChange={event => {
                  if(productForm.images.length + (event.target.files?.length ?? 0) > 12){
                    setAdminMessage("Нийт 12 хүртэл зураг сонгоно уу.");
                    event.target.value="";
                    return;
                  }
                  const added = Array.from(event.target.files ?? []).map(file => {
                    const url = URL.createObjectURL(file);
                    pending.current.set(url, file);
                    return url;
                  });
                  event.target.value = "";
                  const images = [...productForm.images, ...added];
                  setProductForm({...productForm, images, image: images[0] ?? ""});
                }} className="w-full border border-white/20 bg-black p-3" />
                <span className="block text-xs text-gray-400">Зураг {productForm.images.length}/12 · Чирж эсвэл сумаар эрэмбэлнэ. Том JPEG, PNG зургийг автоматаар шахна.</span>
              </label>
              <div className="photos">
                {productForm.images.map((url,index) => {
                  const move = (from:number,to:number) => {
                    const images = [...productForm.images];
                    if (!Number.isInteger(from) || !images[from] || !images[to]) return;
                    images.splice(to,0,...images.splice(from,1));
                    setProductForm({...productForm,images,image:images[0]});
                  };
                  return <div key={url+index} draggable onDragStart={e=>e.dataTransfer.setData("application/x-vault-image",String(index))}
                    onDragOver={e=>e.preventDefault()} onDrop={e=>{
                      e.preventDefault();
                      const from=e.dataTransfer.getData("application/x-vault-image");
                      if (from) move(Number(from),index);
                    }} className="rounded-lg border border-white/15 p-2">
                    <img draggable={false} src={url} alt={"Зураг "+(index+1)} className="aspect-square w-full object-contain"/>
                    <p className="text-xs text-gray-400">{index === 0 ? "Үндсэн зураг" : "Зураг "+(index+1)}</p>
                    <div className="flex flex-wrap items-center justify-between">
                      <button type="button" className="p-2 disabled:opacity-20" aria-label="Урагш" disabled={!index} onClick={()=>move(index,index-1)}>←</button>
                      <button type="button" className="p-2 disabled:opacity-20" aria-label="Хойш" disabled={index===productForm.images.length-1} onClick={()=>move(index,index+1)}>→</button>
                      <button type="button" className="text-xs text-red-300" onClick={()=>{
                        const images=productForm.images.filter((_,i)=>i!==index);
                        if (pending.current.delete(url)) URL.revokeObjectURL(url);
                        setProductForm({...productForm,images,image:images[0]??""});
                      }}>Хасах</button>
                    </div>
                  </div>;
                })}
              </div>
            </div>
            {sizeCategory(productForm.category) && (
              <div className="min-w-0 space-y-4 md:col-span-2">
                <div className="fold">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">Өнгө</h3>
                    <button type="button" onClick={addColor} className="border border-[#d7bd8d]/50 px-3 py-2 text-xs text-[#d7bd8d]">+ Өнгө нэмэх</button>
                  </div>
                </div>
                {!sizesOnly && productForm.variants.map((variant, variantIndex) => (
                  <details key={variantIndex} open={editingProductId===null || variantIndex>=(products.find(p=>p.id===editingProductId)?.variants?.length ?? 0)} className="space-y-3 rounded-lg border border-white/15 p-3">
                    <summary>{variantColors.find(c=>c.value===variant.color)?.label ?? variant.color}</summary>
                    <div className="flex items-center justify-between gap-3">
                      <strong>Өнгө {variantIndex + 1}</strong>
                      <button
                        type="button"
                        onClick={() => {
                          setSizeTarget("all");
                          const remaining=productForm.variants.filter((_, i) => i !== variantIndex);
                          if(!remaining.length && !colorOnly(variant)) remaining.push({...makeVariant(defaultColor),sizes:variant.sizes});
                          setProductForm({...productForm,variants:remaining});
                          setVariantImageFiles((current) => {
                            const next: Record<number, File[]> = {};
                            for (const [key,files] of Object.entries(current)) {
                              const index=Number(key);
                              if(index!==variantIndex) next[index>variantIndex?index-1:index]=files;
                            }
                            return next;
                          });
                        }}
                        className="text-sm text-red-300 underline"
                      >
                        Устгах
                      </button>
                    </div>

                    <div className="space-y-2">
                      <span className="text-sm">Өнгөө сонгоно уу</span>
                      <div className="flex flex-wrap gap-2">
                        {variantColors.map((color) => (
                          <button
                            key={color.value}
                            type="button"
                            aria-pressed={variant.color === color.value}
                            onClick={() => {
                              const variants = [...productForm.variants];
                              variants[variantIndex] = { ...variant, color: color.value };
                              setProductForm({ ...productForm, variants });
                            }}
                            className={`inline-flex min-h-11 items-center gap-2 border px-3 text-sm transition ${variant.color === color.value ? "border-amber-300 bg-amber-300/10" : "border-white/20 hover:border-white/50"}`}
                          >
                            <span
                              aria-hidden="true"
                              className="h-4 w-4 rounded-full border border-white/30"
                              style={{ background: color.swatch }}
                            />
                            {color.label}
                          </button>
                        ))}
                        <button
                          type="button"
                          aria-pressed={!variantColors.some((color) => color.value === variant.color)}
                          onClick={() => {
                            const variants = [...productForm.variants];
                            variants[variantIndex] = { ...variant, color: "Custom" };
                            setProductForm({ ...productForm, variants });
                          }}
                          className={`min-h-11 border px-3 text-sm ${!variantColors.some((color) => color.value === variant.color) ? "border-amber-300 bg-amber-300/10" : "border-white/20 hover:border-white/50"}`}
                        >
                          Өөр өнгө
                        </button>
                      </div>
                      {!variantColors.some((color) => color.value === variant.color) && (
                        <input
                          value={variant.color === "Custom" ? "" : variant.color}
                          onChange={(event) => {
                            const variants = [...productForm.variants];
                            variants[variantIndex] = { ...variant, color: event.target.value };
                            setProductForm({ ...productForm, variants });
                          }}
                          placeholder="Өнгөний нэр"
                          className="w-full border border-white/20 bg-black p-3 text-sm"
                        />
                      )}
                    </div>

                    <label className="block space-y-1 text-sm">
                      <span>Энэ өнгөний үнэ (₮) — хоосон бол үндсэн үнэ</span>
                      <input
                        type="number" inputMode="numeric" pattern="[0-9]*"
                        min="1"
                        value={variant.price ?? ""}
                        onChange={(event) => {
                          const variants = [...productForm.variants];
                          variants[variantIndex] = {
                            ...variant,
                            price: event.target.value ? Number(event.target.value) : undefined,
                          };
                          setProductForm({ ...productForm, variants });
                        }}
                        className="w-full border border-white/20 bg-black p-3"
                      />
                    </label>

                    {productForm.availability==="IN_STOCK" && <label className="block space-y-1 text-sm">
                      <span>Нийлүүлэлт</span>
                      <select
                        value={variant.availability}
                        onChange={(event) => {
                          const variants = [...productForm.variants];
                          variants[variantIndex] = {
                            ...variant,
                            availability: event.target.value as "IN_STOCK" | "PREORDER",
                          };
                          setProductForm({ ...productForm, variants });
                        }}
                        className="w-full border border-white/20 bg-black p-3"
                      >
                        <option value="IN_STOCK">Бэлэн байгаа</option>
                        <option value="PREORDER">Урьдчилсан захиалга</option>
                      </select>
                    </label>}

                    <details className="space-y-2">
                      <summary>Өнгөний зураг · {variant.images.length+(variantImageFiles[variantIndex]?.length ?? 0)}</summary>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={(event) => setVariantImageFiles((current) => ({
                          ...current,
                          [variantIndex]: Array.from(event.target.files ?? []),
                        }))}
                        className="w-full border border-white/20 bg-black p-3 text-sm"
                      />
                      <p className="text-xs text-gray-500">
                        Сонгосон шинэ зураг: {(variantImageFiles[variantIndex] ?? []).length}
                      </p>
                      {variant.images.length > 0 && (
                        <div className="grid grid-cols-3 gap-2">
                          {variant.images.map((url, imageIndex) => (
                            <div key={`${url}-${imageIndex}`} className="space-y-1">
                              <img src={url} alt={`${variant.color} зураг ${imageIndex + 1}`} className="aspect-square w-full object-cover" />
                              <button
                                type="button"
                                onClick={() => {
                                  const variants = [...productForm.variants];
                                  variants[variantIndex] = {
                                    ...variant,
                                    images: variant.images.filter((_, i) => i !== imageIndex),
                                  };
                                  setProductForm({ ...productForm, variants });
                                }}
                                className="text-xs text-red-300 underline"
                              >
                                Зураг устгах
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </details>

                  </details>
                ))}
                <div className="fold space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">Размер</h3>
                    <button type="button" className="border border-[#d7bd8d]/50 px-3 py-2 text-xs text-[#d7bd8d]" onClick={()=>changeSizes(footwear?footwearSizes.slice(2,8):clothingSizes.slice(1))}>
                      {footwear?"+ 38–43":"+ S–3XL"}
                    </button>
                  </div>
                  {productForm.variants.length>1 && <select aria-label="Размер тохируулах өнгө" value={sizeTarget} onChange={e=>setSizeTarget(e.target.value)}>
                    <option value="all">Бүх өнгө</option>
                    {productForm.variants.map((v,i)=><option key={i} value={i}>{variantColors.find(c=>c.value===v.color)?.label ?? v.color}</option>)}
                  </select>}
                  <div className="flex flex-wrap gap-2">
                  {[...new Set([...choices,...selectedRows.flatMap(v=>v.sizes.map(row=>row.size).filter(size=>size!==oneSize))])].map(size=>{
                    const count=selectedRows.filter(v=>v.sizes.some(row=>row.size===size)).length;
                    const active=count>0 && count===selectedRows.length;
                    return <button type="button" key={size} aria-pressed={active?true:count?"mixed":false} onClick={()=>changeSizes([size],active)}
                      className="min-h-10 min-w-10 border border-white/15 px-2 text-sm aria-pressed:border-[#d7bd8d] aria-pressed:bg-[#d7bd8d]/10 aria-pressed:text-[#d7bd8d] aria-[pressed=mixed]:border-dashed">{size}</button>
                  })}
                  </div>
                  <p className="text-xs text-white/55">Размер сонгохгүй бол нэг размертай гэж хадгална.</p>
                </div>
                {availability==="IN_STOCK" && productForm.variants.some(v=>v.availability==="IN_STOCK") && <div className="fold space-y-3">
                  <h3 className="text-sm font-semibold">Үлдэгдэл</h3>
                  {productForm.variants.map((v,i)=>v.availability==="IN_STOCK" && <div key={i}>
                    {!sizesOnly && <p className="mb-2 text-sm text-[#d7bd8d]">{variantColors.find(c=>c.value===v.color)?.label ?? v.color}</p>}
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                    {v.sizes.map(row=><label key={row.size} className="text-xs text-white/70">
                      {row.size===oneSize?"Тоо":row.size}
                      <input aria-label={[sizesOnly?"":v.color,row.size===oneSize?"":row.size,"үлдэгдэл"].filter(Boolean).join(" ")}
                        type="number" inputMode="numeric" pattern="[0-9]*" min="0" step="1" value={row.stock} onFocus={e=>e.target.select()}
                        onChange={e=>{
                          const stock=Math.max(0,Math.floor(Number(e.target.value)));
                          setProductForm({...productForm,variants:productForm.variants.map((item,index)=>i===index?{...v,sizes:v.sizes.map(entry=>entry===row?{...entry,stock}:entry)}:item)});
                        }}/>
                    </label>)}
                    </div>
                  </div>)}
                </div>}
              </div>
            )}

            <label className="space-y-2 text-sm text-gray-300 md:col-span-2">
              <span>Тайлбар</span>
              <textarea value={productForm.description} onChange={(event) => setProductForm({ ...productForm, description: event.target.value })} rows={3} className="w-full border border-white/20 bg-black p-3" />
            </label>
            <details className="fold md:col-span-2">
              <summary>Хямдрал, харагдац, размерын хүснэгт{productForm.hidden?" · Нуусан":""}{productForm.original_price?" · Хямдралтай":""}</summary>
              <div className="mt-3 grid gap-4 md:grid-cols-2">
            <label className="space-y-2 text-sm">Хямдралын өмнөх үнэ (₮)
              <input className="w-full border border-white/20 bg-black p-3" type="number" inputMode="numeric" pattern="[0-9]*" min="1" placeholder="Хямдралгүй бол хоосон үлдээнэ" value={productForm.original_price} onChange={e=>setProductForm({...productForm,original_price:e.target.value})}/>
            </label>
            <label className="flex items-center gap-3"><input type="checkbox" checked={productForm.hidden} onChange={e=>setProductForm({...productForm,hidden:e.target.checked})}/>Дэлгүүрээс түр нуух</label>
            <label className="space-y-2 text-sm md:col-span-2">Размерын хүснэгт · багануудыг | тэмдгээр тусгаарлана
              <textarea className="block w-full border border-white/20 bg-black p-3" maxLength={3000} rows={3} placeholder="Размер | Цээж (см) | Урт (см)" value={productForm.size_guide} onChange={e=>setProductForm({...productForm,size_guide:e.target.value})}/>
            </label>
              </div>
            </details>
            <details className="fold md:col-span-2">
              <summary>Видео, зургийн URL</summary>
              <div className="mt-3 space-y-3 text-sm">
              <label className="block space-y-2">
                <span>Зургийн URL (эхний зураг)</span>
                <input value={productForm.image.startsWith("blob:") ? "" : productForm.image} onChange={(event) => setProductForm({
                  ...productForm,
                  image: event.target.value,
                  images: event.target.value.trim()
                    ? [event.target.value.trim(), ...(productForm.images ?? []).filter((url) => url !== productForm.image && url !== event.target.value.trim())]
                    : (productForm.images ?? []).filter((url) => url !== productForm.image),
                })} placeholder="Зургийн URL оруулах (сонголтоор)" className="w-full border border-white/20 bg-black p-3" />
              </label>
              <label className="block space-y-2">
                <span>Видео нэмэх</span>
                <input type="file" accept="video/*" multiple onChange={(event) => setProductVideoFiles(Array.from(event.target.files ?? []))} className="w-full border border-white/20 bg-black p-3" />
                <span className="block text-xs text-gray-500">Нэг видео 50MB-аас бага байна. Одоо сонгосон: {productVideoFiles.length}</span>
              </label>
              {(productForm.videos ?? []).length > 0 && (
                <div className="space-y-2">
                  {(productForm.videos ?? []).map((url, index) => (
                    <div key={`${url}-${index}`} className="flex flex-wrap items-center justify-between gap-2 border border-white/15 p-3">
                      <a href={url} target="_blank" rel="noreferrer" className="break-all text-xs underline">Видео {index + 1} үзэх</a>
                      <button type="button" onClick={() => setProductForm({
                        ...productForm,
                        videos: (productForm.videos ?? []).filter((_, videoIndex) => videoIndex !== index),
                      })} className="text-xs text-red-300 underline">Устгах</button>
                    </div>
                  ))}
                </div>
              )}
              </div>
            </details>
          </div>
          <div className="mt-4 flex justify-end">
            {editingProductId !== null && (
              <button type="button" onClick={() => void deleteProduct()} className="p-2 text-xs text-red-300">
                Бараа устгах
              </button>
            )}
          </div>
        </section>

   <div hidden={tab!=="orders" && tab!=="reports"} className="mt-5">
   <div className="flex items-center justify-between">
      <h2 className="text-xl font-semibold">{tab==="orders"?"Захиалга · "+shownOrders.length:"Борлуулалтын тайлан"}</h2>
      <button className="text-xs text-[#d7bd8d]" onClick={()=>{setOrderDateFilter("");setOrderSearch("");setOrderFilter("")}}>Шүүлт цэвэрлэх</button>
   </div>
<div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
  <input
    type="text"
    value={orderSearch}
    onChange={(e) => setOrderSearch(e.target.value)}
    placeholder="Нэр, утас эсвэл захиалгын дугаар..."
    className="w-full border border-white/20 bg-black p-3 text-white"
  />
  <input
    type="date"
    value={orderDateFilter}
    onChange={(e) => setOrderDateFilter(e.target.value)}
    className="w-full border border-white/20 bg-black p-3 text-white"
  />
</div>


<div hidden={tab!=="reports"}><SalesPanel orders={filteredOrders} products={products} initial={costs}/></div>
<div hidden={tab!=="orders"}>
<select aria-label="Захиалга шүүх" className="mt-2" value={orderFilter} onChange={e=>setOrderFilter(e.target.value)}>
  <option value="">Бүх төлөв</option>
  <option value="paid">Төлбөр төлсөн</option>
  <option value="review">Шалгах шаардлагатай</option>
  {PREORDER_ORDER_STATUSES.map(status=><option key={status}>{status}</option>)}
</select>
{!shownOrders.length && <p className="mt-6 text-sm text-white/50">Захиалга олдсонгүй</p>}
  <div className="mt-4 space-y-2">
    {shownOrders.map((order) => (
      <details key={order.id} className="rounded-xl border border-white/10 bg-white/[.03] p-3">
        <summary className="list-none">
          <span className="flex items-center justify-between gap-2">
            <span className="truncate text-white">#{order.id} · {order.customer_name}</span>
            <span className="shrink-0">{Number(order.total).toLocaleString("en-US")}₮ ⌄</span>
          </span>
          <span className="mt-1 block text-xs text-white/60">{new Date(order.created_at).toLocaleDateString("mn-MN")} · {order.order_status || "Төлбөр хүлээгдэж байна"}{order.payment_status==="PAID"?" · Төлсөн":""}</span>
          {(order.inventory_issue || order.is_overdue) && <span className="text-xs text-red-300">Шалгах шаардлагатай</span>}
        </summary>
        <div className="mt-3 space-y-2 border-t border-white/10 pt-3 text-sm break-words">
        <p>
          <strong>Нэр:</strong> {order.customer_name}
        </p>
        <p>
          <strong>Утас:</strong> {order.customer_phone}
        </p>
        <p>
          <strong>Хаяг:</strong> {order.customer_address}
        </p>
       
<p>
  <strong>Төлбөр:</strong> {order.payment_method}
</p>
<p className="mt-1">
  <strong>Төлбөрийн төлөв:</strong> {order.payment_status === "PAID" ? "Төлбөр баталгаажсан" : "Төлбөр хүлээгдэж байна"}
</p>
{order.inventory_issue && (
  <p className="mt-2 border border-red-400/40 p-3 text-red-200" role="alert">
    Төлбөр баталгаажсан боловч үлдэгдэл хүрэлцээгүй байна. Нийлүүлэгч/нөөцийг яаралтай шалгана уу.
  </p>
)}
{order.has_preorder && (
  <div className="mt-3 space-y-1">
    <p className="text-amber-200">УРЬДЧИЛСАН ЗАХИАЛГА — 6–9 хоног</p>
    {order.expected_arrival_at && (
      <p className="text-sm text-gray-400">
        Тооцоолсон хугацаа: {new Date(order.expected_arrival_at).toLocaleDateString("mn-MN")}
      </p>
    )}
    {order.is_overdue &&
      !["Хүргэгдсэн", "Цуцлагдсан"].includes(order.order_status ?? "") && (
        <p className="font-semibold text-red-300" role="status">
          ХУГАЦАА ХЭТРЭВ — Админ шалгах шаардлагатай
        </p>
      )}
  </div>
)}
<label className="mt-3 flex flex-col gap-2 text-sm">
  <span><strong>Захиалгын төлөв:</strong></span>
  <select
    value={order.order_status ?? "Төлбөр хүлээгдэж байна"}
    onChange={async (event) => {
      const orderStatus = event.target.value;
      const response = await fetch("/api/admin/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: order.id, orderStatus }),
      });
      const result = await response.json();
      if (!response.ok) {
        setAdminMessage(result.error || "Захиалгын төлөв шинэчилж чадсангүй.");
        return;
      }
      setOrders((current) => current.map((item) => item.id === order.id ? result.order : item));
      setAdminMessage("");
    }}
    className="w-full border border-white/20 bg-black p-3 sm:max-w-sm"
  >
    {PREORDER_ORDER_STATUSES.map((status) => (
      <option
        key={status}
        value={status}
        disabled={status === "Төлбөр баталгаажсан" && order.payment_status !== "PAID"}
      >
        {status}
      </option>
    ))}
  </select>
</label>

<div className="mt-3">
  <strong>Захиалсан бараа:</strong>
  <ul className="mt-2 space-y-2">
    {Array.isArray(order.items) &&
      order.items.map((item, index: number) => (
        <li key={`${item.id ?? item.name ?? "item"}-${index}`} className="text-gray-300">
          {item.name ?? "Нэргүй бараа"} — {Number(item.price ?? 0).toLocaleString()}₮ × {Number(item.quantity ?? 1)}
        </li>
      ))}
  </ul>
</div>

<p>
  <strong>Нийт:</strong>{" "}
  {Number(order.total).toLocaleString()}₮
</p>

        
        <p className="text-gray-500 text-sm mt-2">
          {new Date(order.created_at).toLocaleString("mn-MN")}
        </p>
        </div>
      </details>
    ))}
  </div>
</div>
  </div>
</div>
    </main>
    </div>
  );
}
