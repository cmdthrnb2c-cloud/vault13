import Image from "next/image";

export function BrandLogo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center ${className}`}>
      <Image
        src="/brand/vault13-symbol-full.png"
        alt="VAULT 13"
        width={522}
        height={534}
        priority
        className="h-14 w-auto object-contain sm:h-16"
      />
    </span>
  );
}
