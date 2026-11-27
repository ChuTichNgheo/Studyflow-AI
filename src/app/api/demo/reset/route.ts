import { NextResponse } from "next/server";
import { seedDemoDataset } from "@/db/seed";

export async function POST() {
  try {
    const summary = await seedDemoDataset({ reset: true });
    return NextResponse.json({
      ok: true,
      message: "Đã khôi phục dữ liệu Demo Hội đồng sạch đẹp (0% trùng lịch)!",
      summary,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể reset dữ liệu mẫu.",
      },
      { status: 500 }
    );
  }
}
