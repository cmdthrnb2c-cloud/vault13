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
        className="h-32 w-auto object-contain md:h-40"
      />
    </span>
  );
}
