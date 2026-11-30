/**
 * Centralized brand configuration (API_CONTRACTS.md §5).
 * Change product name, tagline, theme colors, or domain here in one place.
 */
export const BRAND_CONFIG = {
  appName: "WorkAgent",
  shortName: "WorkAgent",
  tagline: "Trợ lý Điều phối Lịch trình & Năng suất AI",
  description:
    "Nền tảng lập kế hoạch và điều phối lịch trình 0% trùng lịch kết hợp AI đa phương thức, quản lý minh chứng và Hồ sơ Năng lực xác thực.",
  ownerTeam: "WorkAgent Team",
  defaultInstitution: "Đại học Lạc Hồng (LHU)",
  primaryColor: "#0f766e",
  backgroundColor: "#09090b",
  publicDomain:
    process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000",
  supportEmail:
    process.env.VAPID_SUBJECT?.replace(/^mailto:/i, "").trim() ||
    "support@workagent.app",
} as const;
