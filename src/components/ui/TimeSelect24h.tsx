"use client";

import { useMemo } from "react";

const BASE_TIME_OPTIONS: string[] = (() => {
  const opts: string[] = [];
  for (let h = 0; h < 24; h++) {
    for (const m of [0, 15, 30, 45]) {
      opts.push(
        `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
      );
    }
  }
  return opts;
})();

interface TimeSelect24hProps {
  value: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
}

/**
 * Deterministic 24-hour (`HH:mm`) time picker that avoids OS/browser 12h AM/PM rendering.
 */
export function TimeSelect24h({
  value,
  onChange,
  ariaLabel,
  className = "",
  disabled = false,
}: TimeSelect24hProps) {
  const options = useMemo(() => {
    if (!value || BASE_TIME_OPTIONS.includes(value)) {
      return BASE_TIME_OPTIONS;
    }
    return [...BASE_TIME_OPTIONS, value].sort((a, b) => a.localeCompare(b));
  }, [value]);

  return (
    <select
      value={value}
      disabled={disabled}
      aria-label={ariaLabel}
      onChange={(e) => onChange(e.target.value)}
      className={className}
    >
      {options.map((slot) => (
        <option key={slot} value={slot}>
          {slot}
        </option>
      ))}
    </select>
  );
}
