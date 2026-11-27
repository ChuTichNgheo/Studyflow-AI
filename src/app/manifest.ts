import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "StudyFlow AI — Zero-Friction AI Study Planner",
    short_name: "StudyFlow AI",
    description:
      "Ứng dụng Web PWA lập kế hoạch & điều phối học tập tự động bằng Kiến trúc lai Hybrid AI + Deterministic Scheduler (ĐH Lạc Hồng - LHU).",
    start_url: "/",
    display: "standalone",
    background_color: "#0f172a",
    theme_color: "#2563eb",
    orientation: "portrait-primary",
    lang: "vi",
    categories: ["education", "productivity"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
