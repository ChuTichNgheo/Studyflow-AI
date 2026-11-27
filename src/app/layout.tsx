import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin", "vietnamese"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "StudyFlow AI — Zero-Friction AI Study Planner",
  description:
    "Ứng dụng Web PWA lập kế hoạch & điều phối học tập tự động bằng Kiến trúc lai Hybrid AI + Deterministic Scheduler (Đồ án Nhập môn ngành - LHU).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={inter.variable}>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
