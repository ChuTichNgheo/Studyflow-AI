import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { BRAND_CONFIG } from "@/config/brand";
import { getPersonaConfig } from "@/config/personas";
import { getPgDb } from "@/db/pg";
import { PublicCvView } from "@/components/public-cv/PublicCvView";
import { PublicPinGate } from "@/components/public-cv/PublicPinGate";
import { getPublicCvUnlockCookieName } from "@/lib/crypto/pin";
import { buildPublicCvUrl, generateQrSvg } from "@/lib/cv/qr";
import {
  PUBLIC_SLUG_REGEX,
  resolvePublicPortfolioForVisitor,
} from "@/server/services/public-portfolio.service";

export const dynamic = "force-dynamic";

async function resolveRequestOrigin(): Promise<string> {
  try {
    const hdrs = await headers();
    const host = hdrs.get("x-forwarded-host") || hdrs.get("host");
    const proto = hdrs.get("x-forwarded-proto") || "https";
    if (host) {
      const safeProto =
        host.startsWith("localhost") || host.startsWith("127.0.0.1")
          ? "http"
          : proto.split(",")[0]?.trim() || "https";
      return `${safeProto}://${host.split(",")[0]?.trim()}`;
    }
  } catch {
    // Fall back to configured public domain
  }
  return BRAND_CONFIG.publicDomain;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug: rawSlug } = await params;
  const slug = rawSlug.trim().toLowerCase();

  // Never pass unlock cookie to metadata so crawlers cannot bypass PIN via OG tags
  const resolved = await resolvePublicPortfolioForVisitor(getPgDb(), slug, {
    incrementView: false,
  });

  if (resolved.status === "not_found") {
    return {
      title: `Không tìm thấy hồ sơ — ${BRAND_CONFIG.appName}`,
      robots: { index: false, follow: false },
    };
  }

  if (resolved.status === "pin_required") {
    return {
      title: `Hồ sơ được bảo vệ bằng mã PIN — ${BRAND_CONFIG.appName}`,
      description: `Nhập mã PIN để xem Hồ sơ Năng lực Verified Proof trên ${BRAND_CONFIG.appName}.`,
      robots: { index: false, follow: false },
    };
  }

  const { data, visibility, pinProtected } = resolved;
  const personaDef = getPersonaConfig(data.persona);
  const title = data.headline
    ? `${data.displayName} — ${data.headline} | ${BRAND_CONFIG.appName}`
    : `${data.displayName} — Hồ sơ Verified Proof (${personaDef.shortName}) | ${BRAND_CONFIG.appName}`;

  const descParts: string[] = [];
  if (data.bio) {
    descParts.push(data.bio.slice(0, 150));
  } else {
    descParts.push(`Hồ sơ năng lực xác thực (Verified Proof) trên ${BRAND_CONFIG.appName}.`);
  }
  if (data.academicSummary?.cumulativeGpa4 !== null && data.academicSummary?.cumulativeGpa4 !== undefined) {
    descParts.push(`GPA ${data.academicSummary.cumulativeGpa4.toFixed(2)}/4.0`);
  }
  if (data.proofs.length > 0) {
    descParts.push(`${data.proofs.length} minh chứng xác thực`);
  }

  const description = descParts.join(" · ");
  const canonicalUrl = buildPublicCvUrl(data.slug);
  const allowIndex = visibility === "public" && !pinProtected;

  return {
    title,
    description,
    robots: allowIndex
      ? { index: true, follow: true }
      : { index: false, follow: false },
    openGraph: {
      title,
      description,
      type: "profile",
      url: canonicalUrl,
      siteName: BRAND_CONFIG.appName,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export default async function PublicCvPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug: rawSlug } = await params;
  const slug = rawSlug.trim().toLowerCase();

  if (!PUBLIC_SLUG_REGEX.test(slug)) {
    notFound();
  }

  const cookieStore = await cookies();
  const unlockCookieToken =
    cookieStore.get(getPublicCvUnlockCookieName(slug))?.value ?? null;

  const resolved = await resolvePublicPortfolioForVisitor(getPgDb(), slug, {
    unlockCookieToken,
    incrementView: true,
  });

  if (resolved.status === "not_found") {
    notFound();
  }

  if (resolved.status === "pin_required") {
    return <PublicPinGate slug={resolved.slug} />;
  }

  const origin = await resolveRequestOrigin();
  const publicUrl = buildPublicCvUrl(resolved.data.slug, origin);
  const qrSvg = await generateQrSvg(publicUrl);

  return (
    <PublicCvView
      portfolio={resolved.data}
      qrSvg={qrSvg}
      publicUrl={publicUrl}
      visibility={resolved.visibility}
      pinProtected={resolved.pinProtected}
    />
  );
}
