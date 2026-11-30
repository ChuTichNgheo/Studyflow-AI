import QRCode from "qrcode";
import { BRAND_CONFIG } from "@/config/brand";

/**
 * Builds the canonical shareable URL for a workspace's Public CV `/p/[slug]`.
 */
export function buildPublicCvUrl(slug: string, origin?: string | null): string {
  const cleanOrigin = (origin?.trim() || BRAND_CONFIG.publicDomain).replace(
    /\/+$/,
    ""
  );
  const cleanSlug = slug.trim().toLowerCase();
  return `${cleanOrigin}/p/${encodeURIComponent(cleanSlug)}`;
}

/**
 * Generates a crisp inline SVG vector QR code for A4 PDF print and web preview.
 */
export async function generateQrSvg(
  targetUrl: string,
  options?: {
    darkColor?: string;
    lightColor?: string;
    margin?: number;
  }
): Promise<string> {
  const svg = await QRCode.toString(targetUrl, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: options?.margin ?? 1,
    color: {
      dark: options?.darkColor ?? "#0f172a",
      light: options?.lightColor ?? "#ffffff",
    },
  });

  // Ensure crisp scaling inside fixed-size containers on both web and A4 print
  return svg
    .replace(/^<\?xml[^>]*>\s*/i, "")
    .replace("<svg ", '<svg class="sf-qr-svg" role="img" aria-label="QR Code Public CV" ');
}
