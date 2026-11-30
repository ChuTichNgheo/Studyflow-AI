"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "@/components/theme/ThemeProvider";

interface ThemeToggleButtonProps {
  className?: string;
  showLabel?: boolean;
}

const LABELS = {
  light: "Giao diện Sáng (bấm để đổi)",
  dark: "Giao diện Tối (bấm để đổi)",
  system: "Theo hệ thống (bấm để đổi)",
} as const;

const SHORT_LABELS = {
  light: "Sáng",
  dark: "Tối",
  system: "Tự động",
} as const;

export function ThemeToggleButton({
  className = "",
  showLabel = false,
}: ThemeToggleButtonProps) {
  const { theme, cycleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={cycleTheme}
      title={LABELS[theme]}
      aria-label={LABELS[theme]}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-1.5 text-[var(--muted-foreground)] transition hover:bg-[var(--muted)] hover:text-[var(--foreground)] ${className}`}
    >
      {theme === "dark" ? (
        <Moon className="h-4 w-4" />
      ) : theme === "light" ? (
        <Sun className="h-4 w-4" />
      ) : (
        <Monitor className="h-4 w-4" />
      )}
      {showLabel && (
        <span className="text-xs font-medium">{SHORT_LABELS[theme]}</span>
      )}
    </button>
  );
}
