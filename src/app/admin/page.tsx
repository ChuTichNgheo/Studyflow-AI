import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldAlert, ArrowLeft } from "lucide-react";
import { AdminTelemetryDashboard } from "@/components/admin/AdminTelemetryDashboard";
import { BRAND_CONFIG } from "@/config/brand";
import { getPgDb } from "@/db/pg";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getAuthenticatedSupabaseUser } from "@/lib/supabase/server";
import { extractAuthUserProfile } from "@/server/auth/bootstrap";
import { resolveWorkspaceContextForUser } from "@/server/auth/workspace-context";
import { getAdminTelemetrySnapshot } from "@/server/services/admin-telemetry.service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `Admin Telemetry — ${BRAND_CONFIG.appName}`,
  robots: { index: false, follow: false },
};

export default async function AdminTelemetryPage() {
  if (!isSupabaseConfigured()) {
    redirect("/login?next=/admin");
  }

  const authUser = await getAuthenticatedSupabaseUser();
  if (!authUser) {
    redirect("/login?next=/admin");
  }

  const pgDb = getPgDb();
  const ctx = await resolveWorkspaceContextForUser(
    pgDb,
    extractAuthUserProfile(authUser)
  );

  if (ctx.role !== "admin") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12 dark:bg-slate-950">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <p className="text-xs font-bold tracking-wider text-rose-600 uppercase dark:text-rose-400">
            403 Forbidden
          </p>
          <h1 className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100">
            Khu vực dành riêng cho Quản trị viên
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Tài khoản hiện tại không có quyền{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs dark:bg-slate-800">
              admin
            </code>{" "}
            để xem bảng điều khiển Telemetry vận hành hệ thống.
          </p>
          <div className="mt-6">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <ArrowLeft className="h-4 w-4" />
              Quay lại không gian làm việc
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const initialSnapshot = await getAdminTelemetrySnapshot(pgDb, {
    windowDays: 30,
  });

  return <AdminTelemetryDashboard initialData={initialSnapshot} />;
}
