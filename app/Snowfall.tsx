import type { CSSProperties } from "react";

const snowflakes = Array.from({ length: 30 }, (_, index) => ({
  left: `${(index * 37 + 5) % 100}%`,
  top: `${(index * 41 + 11) % 100}%`,
  delay: `-${(index * 3) % 22}s`,
  duration: `${18 + (index * 5) % 15}s`,
  size: `${12 + ((index * 7) % 12)}px`,
  opacity: 0.28 + (((index * 11) % 36) / 100),
  drift: index % 4,
  glyph: ["❄︎", "❅", "❆"][index % 3],
}));

export function Snowfall({ className = "" }: { className?: string }) {
  return (
    <div
      className={`pointer-events-none fixed inset-0 overflow-hidden ${className}`}
      aria-hidden="true"
    >
      {snowflakes.map((flake, index) => (
        <span
          key={index}
          className={`vault-snowflake vault-snowflake--drift-${flake.drift}`}
          style={{
            left: flake.left,
            top: flake.top,
            animationDelay: flake.delay,
            animationDuration: flake.duration,
            "--flake-size": flake.size,
            "--flake-opacity": flake.opacity,
          } as CSSProperties}
        >
          {flake.glyph}
        </span>
      ))}
    </div>
  );
}
