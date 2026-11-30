import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { BRAND_CONFIG } from "@/config/brand";

export default function PublicCvNotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-16 text-center dark:bg-slate-950">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
          Không tìm thấy hồ sơ công khai
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
          Liên kết này có thể không tồn tại, đang được đặt ở chế độ{" "}
          <strong>Riêng tư</strong> hoặc đã hết hạn chia sẻ.
        </p>
        <div className="mt-6">
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-blue-700"
          >
            Về trang chủ {BRAND_CONFIG.appName}
          </Link>
        </div>
      </div>
    </main>
  );
}
