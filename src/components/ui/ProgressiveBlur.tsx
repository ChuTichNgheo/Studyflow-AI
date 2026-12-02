"use client";

import type { CSSProperties } from "react";

interface ProgressiveBlurProps {
  /** Edge where the blur intensifies ("top" fades downward, "bottom" fades upward) */
  direction?: "top" | "bottom";
  /** Additional Tailwind classes for positioning and height (e.g. "h-16", "h-24") */
  className?: string;
  /** Maximum blur intensity in px at the strongest edge */
  maxBlurPx?: number;
  /** Optional subtle surface tint at the strongest edge (e.g. "var(--card)", "rgba(9,9,11,0.72)") */
  tintColor?: string;
}

const LAYERS = [
  { blurFactor: 0.08, start: 0, mid: 25, end: 50 },
  { blurFactor: 0.22, start: 18, mid: 45, end: 72 },
  { blurFactor: 0.5, start: 38, mid: 65, end: 88 },
  { blurFactor: 1, start: 58, mid: 85, end: 100 },
] as const;

/**
 * Multi-layer CSS Progressive Blur (smooth 0px -> maxBlurPx gradient blur).
 * Always pointer-events-none and hidden in print so clicks and PDF A4 exports stay clean.
 */
export function ProgressiveBlur({
  direction = "bottom",
  className = "h-12",
  maxBlurPx = 12,
  tintColor,
}: ProgressiveBlurProps) {
  const angle = direction === "bottom" ? "to bottom" : "to top";

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none overflow-hidden print:hidden ${className}`}
    >
      {LAYERS.map((layer, index) => {
        const blur = Math.max(0.5, Number((maxBlurPx * layer.blurFactor).toFixed(2)));
        const mask = `linear-gradient(${angle}, rgba(0,0,0,0) ${layer.start}%, rgba(0,0,0,1) ${layer.mid}%, rgba(0,0,0,1) ${layer.end}%)`;
        const style: CSSProperties = {
          backdropFilter: `blur(${blur}px)`,
          WebkitBackdropFilter: `blur(${blur}px)`,
          maskImage: mask,
          WebkitMaskImage: mask,
        };
        return <div key={index} className="absolute inset-0" style={style} />;
      })}
      {tintColor && (
        <div
          className="absolute inset-0"
          style={{
            background: `linear-gradient(${angle}, transparent 0%, ${tintColor} 100%)`,
          }}
        />
      )}
    </div>
  );
}
