import Image from "next/image";

export function BrandLogo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <Image
        src="/brand/vault13-v13-mark.png"
        alt=""
        aria-hidden="true"
        width={96}
        height={96}
        priority
        className="h-10 w-10 shrink-0 object-contain sm:h-12 sm:w-12"
      />
      <span className="flex flex-col leading-none">
        <span className="whitespace-nowrap text-[17px] font-semibold tracking-[0.17em] text-[#f3f0e9] sm:text-[19px]">
          VAULT<span className="text-[#c9ad72]"> 13</span>
        </span>
        <span className="mt-1.5 whitespace-nowrap text-[7px] font-medium tracking-[0.17em] text-white/45 sm:text-[8px] sm:tracking-[0.2em]">
          TIME · MUSIC · CULTURE
        </span>
      </span>
    </span>
  );
}
