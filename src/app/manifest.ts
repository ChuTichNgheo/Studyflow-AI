import type { MetadataRoute } from "next";
import { BRAND_CONFIG } from "@/config/brand";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${BRAND_CONFIG.appName} — ${BRAND_CONFIG.tagline}`,
    short_name: BRAND_CONFIG.shortName,
    description: BRAND_CONFIG.description,
    start_url: "/",
    display: "standalone",
    background_color: BRAND_CONFIG.backgroundColor,
    theme_color: BRAND_CONFIG.primaryColor,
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
