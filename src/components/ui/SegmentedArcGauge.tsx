"use client";

interface SegmentedArcGaugeProps {
  /** Percentage from 0 to 100 */
  percent: number;
  /** Main big readout in the center (e.g. "80%", "3.65") */
  valueLabel: string;
  /** Subtitle directly below the value (e.g. "hoàn thành tuần", "/ 4.00 GPA") */
  sublabel?: string;
  /** Number of radial segments along the 180° arc */
  segments?: number;
  /** Visual color tone for active segments */
  tone?: "teal" | "emerald" | "amber" | "zinc";
  /** Optional width/height size class */
  className?: string;
}

const TONE_COLORS: Record<
  NonNullable<SegmentedArcGaugeProps["tone"]>,
  { activeStart: string; activeEnd: string }
> = {
  teal: { activeStart: "#0f766e", activeEnd: "#2dd4bf" },
  emerald: { activeStart: "#047857", activeEnd: "#34d399" },
  amber: { activeStart: "#b45309", activeEnd: "#fbbf24" },
  zinc: { activeStart: "#27272a", activeEnd: "#71717a" },
};

function interpolateHex(startHex: string, endHex: string, t: number): string {
  const s = startHex.replace("#", "");
  const e = endHex.replace("#", "");
  const r1 = parseInt(s.slice(0, 2), 16);
  const g1 = parseInt(s.slice(2, 4), 16);
  const b1 = parseInt(s.slice(4, 6), 16);
  const r2 = parseInt(e.slice(0, 2), 16);
  const g2 = parseInt(e.slice(2, 4), 16);
  const b2 = parseInt(e.slice(4, 6), 16);
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const b = Math.round(b1 + (b2 - b1) * t);
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Print-safe SVG segmented half-donut arc gauge (inspired by Atmospheric Soft Bento dashboards).
 */
export function SegmentedArcGauge({
  percent,
  valueLabel,
  sublabel,
  segments = 24,
  tone = "teal",
  className = "w-full max-w-[210px]",
}: SegmentedArcGaugeProps) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const activeCount = Math.round((clamped / 100) * segments);
  const palette = TONE_COLORS[tone];

  const cx = 110;
  const cy = 104;
  const innerR = 64;
  const outerR = 88;

  // Sweep from 195deg (slightly below left horizontal) to -15deg (slightly below right horizontal)
  const startDeg = 195;
  const endDeg = -15;
  const totalSweep = startDeg - endDeg;

  const ticks = Array.from({ length: segments }, (_, i) => {
    const ratio = segments > 1 ? i / (segments - 1) : 0;
    const deg = startDeg - ratio * totalSweep;
    const rad = (deg * Math.PI) / 180;
    const x1 = cx + innerR * Math.cos(rad);
    const y1 = cy - innerR * Math.sin(rad);
    const x2 = cx + outerR * Math.cos(rad);
    const y2 = cy - outerR * Math.sin(rad);
    const isActive = i < activeCount;
    const stroke = isActive
      ? interpolateHex(palette.activeStart, palette.activeEnd, ratio)
      : undefined;

    return { x1, y1, x2, y2, isActive, stroke };
  });

  return (
    <div className={`relative mx-auto flex flex-col items-center ${className}`}>
      <svg
        viewBox="0 0 220 124"
        className="h-auto w-full overflow-visible"
        role="img"
        aria-label={`${valueLabel}${sublabel ? ` ${sublabel}` : ""}`}
      >
        {ticks.map((tick, idx) => (
          <line
            key={idx}
            x1={tick.x1}
            y1={tick.y1}
            x2={tick.x2}
            y2={tick.y2}
            stroke={tick.isActive ? tick.stroke : "currentColor"}
            strokeWidth={5.2}
            strokeLinecap="round"
            className={
              tick.isActive
                ? ""
                : "text-zinc-200/90 dark:text-white/12 print:text-zinc-200"
            }
          />
        ))}
      </svg>

      <div className="pointer-events-none absolute inset-x-0 bottom-1 flex flex-col items-center text-center">
        <span className="font-mono text-3xl font-extrabold leading-none tracking-tight tabular-nums text-[var(--foreground)]">
          {valueLabel}
        </span>
        {sublabel && (
          <span className="mt-1 text-[11px] font-medium text-[var(--muted-foreground)]">
            {sublabel}
          </span>
        )}
      </div>
    </div>
  );
}
