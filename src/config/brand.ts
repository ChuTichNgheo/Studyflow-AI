/**
 * Centralized brand configuration (API_CONTRACTS.md §5).
 * Change product name, tagline, theme colors, or domain here in one place.
 */
export const BRAND_CONFIG = {
  appName: "StudyFlow AI",
  shortName: "StudyFlow AI",
  tagline: "Zero-Friction AI Study Planner",
  description:
    "Ứng dụng Web PWA lập kế hoạch & điều phối học tập tự động bằng Kiến trúc lai Hybrid AI + Deterministic Scheduler (0% trùng lịch).",
  ownerTeam: "StudyFlow Team",
  defaultInstitution: "Đại học Lạc Hồng (LHU)",
  primaryColor: "#0f766e",
  backgroundColor: "#09090b",
  publicDomain:
    process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000",
  supportEmail:
    process.env.VAPID_SUBJECT?.replace(/^mailto:/i, "").trim() ||
    "support@studyflow.app",
} as const;
