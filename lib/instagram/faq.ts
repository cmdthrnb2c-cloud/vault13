import { PREORDER_ARRIVAL_DAYS } from "@/lib/commerce";
import type { IntentName } from "@/lib/instagram/intent";

const FAQ_REPLIES: Partial<Record<IntentName, string>> = {
  warranty:
    "Баталгааны нөхцөл, хугацааны баталгаатай мэдээлэл одоогоор алга. Ямар загвар сонирхож байгаагаа хэлбэл тухайн цагийн мэдээллийг шалгаж өгье.",
  quality:
    "Чанарын үзүүлэлтийг загвар бүрээр нь шалгах хэрэгтэй. Каталогт баталгаатай мэдээлэл алга байна. Ямар загвар сонирхож байна вэ?",
  delivery:
    "Тийм, захиалгад хүргэлтийн хаяг авдаг. Хүргэлтийн үнэ, яг хүрэх хугацааны мэдээлэл одоогоор баталгаатай эх сурвалжид алга.",
};

export function storeFaqReply(intent: IntentName, isPreorder = false) {
  if (intent === "delivery" && isPreorder) {
    return `Захиалгын барааны төлбөрийг 100% урьдчилж төлнө. Захиалга баталгаажсанаас хойш ${PREORDER_ARRIVAL_DAYS}т ирнэ.`;
  }
  return FAQ_REPLIES[intent] ?? null;
}

export function waterResistanceReply(input: {
  productName?: string;
  verifiedDetail?: string | null;
}) {
  if (!input.productName) {
    return "Ямар загварын цаг вэ? Усны хамгаалалтыг тухайн загварын баталгаатай мэдээллээс шалгаж өгье.";
  }
  if (input.verifiedDetail) {
    return `«${input.productName}»-ийн мэдээлэлд: ${input.verifiedDetail}. Усанд сэлэхэд тохирно гэж үүнээс дүгнэхгүй.`;
  }
  return `«${input.productName}»-ийн усны хамгаалалтын мэдээлэл каталогоос олдсонгүй. Усанд зүүж болох эсэхийг баттай хэлж чадахгүй байна.`;
}
