import fs from "node:fs";
import { NextResponse } from "next/server";
import {
  getMimeFromFilename,
  resolveSafeUploadPath,
} from "@/lib/storage/uploads";

export async function GET(
  _request: Request,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path: segments } = await context.params;
  const diskPath = resolveSafeUploadPath(segments);

  if (!diskPath) {
    return NextResponse.json({ error: "Không tìm thấy tệp ảnh" }, { status: 404 });
  }

  const buffer = fs.readFileSync(diskPath);
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": getMimeFromFilename(diskPath),
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
