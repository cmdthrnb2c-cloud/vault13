"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BrandLogo } from "./BrandLogo";

export default function Home() {
  const [media, setMedia] = useState<Record<string, string>>({});

  useEffect(() => {
    fetch("/api/storefront-media", { cache: "no-store" })
      .then((response) => response.json())
      .then((result) => setMedia(result.media ?? {}))
      .catch((error) => console.error("Storefront media load error:", error));
  }, []);

  const watchImage = media.watch_hero || "/products/hero-watch.jpg";
  // The owner image is fixed. A stored culture_hero value must not replace it.
  const cultureImage = "/products/culture-hero-reference.jpg";

  return (
    <main className="vault-home relative min-h-screen overflow-x-hidden bg-[#0c0b0b] text-[#f3eee6] selection:bg-[#641a26] selection:text-white">
      <div className="vault-spark pointer-events-none fixed inset-0 z-30" aria-hidden="true" />
      <div className="relative z-10 mx-auto flex min-h-screen max-w-[1440px] flex-col px-4 py-6 sm:px-9 sm:py-8 lg:px-14">
        <header className="flex items-center">
          <Link href="/" aria-label="VAULT 13 home" className="inline-flex items-center">
            <BrandLogo />
          </Link>
        </header>

        <section className="flex flex-1 flex-col justify-center py-8 sm:py-12">
          <h1 className="max-w-5xl font-serif text-[clamp(3.1rem,9vw,6.6rem)] leading-[0.88] tracking-[-0.045em]">
            QUIETLY DISTINCT.
          </h1>
          <p className="mt-5 max-w-xl text-[15px] leading-7 text-white/72 sm:text-base">
            Timepieces, apparel, music and culture—curated for your own kind of presence.
          </p>
          <p className="mt-8 text-[11px] font-semibold tracking-[0.28em] text-[#c4a484]">
            DISCOVER THE COLLECTION
          </p>

          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
            <Link
              href="/watches"
              className="group relative flex min-h-[420px] flex-col justify-end overflow-hidden border border-white/15 bg-[#100d0d] p-6 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c4a484] sm:min-h-[520px] sm:p-8 md:min-h-[62vh]"
            >
              <div
                className="absolute inset-0 bg-cover bg-[center_42%] opacity-85 transition duration-700 group-hover:scale-[1.03]"
                style={{ backgroundImage: `url("${watchImage}")` }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0c0b0b] via-[#0c0b0b]/50 to-[#0c0b0b]/15" />
              <div className="relative">
                <p className="text-[10px] tracking-[0.28em] text-[#d8c5aa]">01</p>
                <h2 className="mt-2 font-serif text-5xl tracking-[-0.03em] sm:text-6xl">WATCHES</h2>
              </div>
            </Link>

            <Link
              href="/culture"
              className="group relative flex min-h-[420px] flex-col justify-end overflow-hidden border border-[#8e2a38] bg-[#6e2430] p-6 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c4a484] sm:min-h-[520px] sm:p-8 md:min-h-[62vh]"
            >
              <div
                className="absolute inset-x-4 top-4 bottom-36 bg-contain bg-center bg-no-repeat sm:inset-x-6 sm:top-6"
                style={{ backgroundImage: `url("${cultureImage}")` }}
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-[#641a26] from-45% via-[#6e2430]/95 to-transparent" />
              <div className="relative">
                <p className="text-[10px] tracking-[0.28em] text-[#f3eee6]/80">02</p>
                <h2 className="mt-2 font-serif text-5xl tracking-[-0.03em] text-[#f3eee6] sm:text-6xl">CULTURE</h2>
              </div>
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
