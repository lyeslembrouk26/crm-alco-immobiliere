/** Motif décoratif inspiré de l'arc du logo ALCO */
export function ArcDecor({ className = "", tone = "light", lines = 5, thick = true }: { className?: string; tone?: "light" | "dark" | "brand"; lines?: number; thick?: boolean }) {
  const stroke = tone === "light" ? "#ffffff" : tone === "brand" ? "#367a63" : "#0d3a35";
  return (
    <svg viewBox="0 0 400 220" className={`pointer-events-none ${className}`} fill="none" aria-hidden>
      {Array.from({ length: lines }).map((_, i) => (
        <path key={i} d={`M ${-20 + i * 14} 220 C ${60 + i * 10} ${60 - i * 6}, ${300 - i * 8} ${40 - i * 4}, ${420 - i * 6} ${150 + i * 8}`}
          stroke={stroke} strokeOpacity={0.05 + (lines - i) * 0.025} strokeWidth={i === 0 && thick ? 14 : 1.2} strokeLinecap="round" />
      ))}
    </svg>
  );
}

/** L'arc seul (accent de titre) */
export function ArcMark({ className = "w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 22" className={className} aria-hidden>
      <path d="M2 20 C 14 4, 44 0, 62 12 C 44 6, 18 8, 8 20 Z" fill="#367a63" />
    </svg>
  );
}
