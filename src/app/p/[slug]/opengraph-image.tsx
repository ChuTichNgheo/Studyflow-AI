import { ImageResponse } from "next/og";
import { BRAND_CONFIG } from "@/config/brand";
import { getPersonaConfig } from "@/config/personas";
import { getPgDb } from "@/db/pg";
import { resolvePublicPortfolioForVisitor } from "@/server/services/public-portfolio.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug: rawSlug } = await params;
  const slug = rawSlug.trim().toLowerCase();

  // Never bypass PIN protection in OG image generation
  const resolved = await resolvePublicPortfolioForVisitor(getPgDb(), slug, {
    incrementView: false,
  });

  if (resolved.status !== "ok") {
    return new ImageResponse(
      (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "64px",
            background: "linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)",
            color: "#ffffff",
            fontFamily: "sans-serif",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <div
              style={{
                padding: "10px 20px",
                borderRadius: "999px",
                background: "rgba(255,255,255,0.14)",
                fontSize: "24px",
                fontWeight: 700,
              }}
            >
              {BRAND_CONFIG.appName} · Verified Proof
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
            <div style={{ fontSize: "54px", fontWeight: 800, lineHeight: 1.15 }}>
              {resolved.status === "pin_required"
                ? "Hồ sơ được bảo vệ bằng mã PIN"
                : "Hồ sơ Năng lực Verified Proof"}
            </div>
            <div style={{ fontSize: "26px", color: "#cbd5e1" }}>
              {resolved.status === "pin_required"
                ? "Mở liên kết và nhập mã PIN để xem thông tin chi tiết."
                : BRAND_CONFIG.tagline}
            </div>
          </div>
          <div style={{ fontSize: "22px", color: "#94a3b8" }}>
            {BRAND_CONFIG.publicDomain}
          </div>
        </div>
      ),
      {
        ...size,
        headers: { "X-Robots-Tag": "noindex, nofollow" },
      }
    );
  }

  const { data, visibility } = resolved;
  const persona = getPersonaConfig(data.persona);

  const metrics: Array<{ label: string; value: string }> = [];
  if (data.academicSummary?.cumulativeGpa4 !== null && data.academicSummary?.cumulativeGpa4 !== undefined) {
    metrics.push({
      label: "GPA Tích lũy",
      value: `${data.academicSummary.cumulativeGpa4.toFixed(2)} / 4.0`,
    });
  }
  if (data.academicSummary) {
    metrics.push({
      label: "Tín chỉ",
      value: `${data.academicSummary.earnedCredits} TC`,
    });
  }
  if (data.studyStats) {
    metrics.push({
      label: "Giờ tập trung",
      value: `${data.studyStats.totalFocusHours}h`,
    });
  }
  metrics.push({
    label: "Minh chứng",
    value: `${data.proofs.length} mục`,
  });

  const headers: Record<string, string> = {};
  if (visibility === "unlisted") {
    headers["X-Robots-Tag"] = "noindex, nofollow";
  }

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          background:
            data.theme === "minimal"
              ? "#0f172a"
              : data.theme === "academic"
              ? "linear-gradient(135deg, #1e293b 0%, #312e81 100%)"
              : "linear-gradient(135deg, #0f172a 0%, #1d4ed8 60%, #0f766e 100%)",
          color: "#ffffff",
          fontFamily: "sans-serif",
        }}
      >
        {/* Top bar */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              padding: "10px 22px",
              borderRadius: "999px",
              background: "rgba(16, 185, 129, 0.2)",
              border: "1px solid rgba(52, 211, 153, 0.45)",
              color: "#a7f3d0",
              fontSize: "22px",
              fontWeight: 700,
            }}
          >
            ✓ Verified Proof · {persona.shortName}
          </div>
          <div style={{ fontSize: "22px", color: "#cbd5e1", fontWeight: 600 }}>
            {BRAND_CONFIG.appName}
          </div>
        </div>

        {/* Main Identity */}
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div style={{ fontSize: "62px", fontWeight: 900, lineHeight: 1.1 }}>
            {data.displayName}
          </div>
          {data.headline && (
            <div style={{ fontSize: "30px", color: "#e2e8f0", fontWeight: 500 }}>
              {data.headline.slice(0, 96)}
            </div>
          )}
        </div>

        {/* Metrics row */}
        <div style={{ display: "flex", gap: "20px" }}>
          {metrics.slice(0, 4).map((m) => (
            <div
              key={m.label}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "6px",
                padding: "18px 26px",
                borderRadius: "18px",
                background: "rgba(255,255,255,0.1)",
                border: "1px solid rgba(255,255,255,0.16)",
                minWidth: "210px",
              }}
            >
              <div style={{ fontSize: "18px", color: "#cbd5e1" }}>{m.label}</div>
              <div style={{ fontSize: "32px", fontWeight: 800, color: "#ffffff" }}>
                {m.value}
              </div>
            </div>
          ))}
        </div>
      </div>
    ),
    {
      ...size,
      headers,
    }
  );
}
