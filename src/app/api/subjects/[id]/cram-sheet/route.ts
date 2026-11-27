import { NextResponse } from "next/server";
import { z } from "zod";
import { generateCramSheetForSubject } from "@/lib/ai/cram-sheet";

const bodySchema = z.object({
  saveToVault: z.boolean().default(false),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const raw = await request.json().catch(() => ({}));
    const parsed = bodySchema.safeParse(raw);

    const result = await generateCramSheetForSubject({
      subjectId: id,
      saveToVault: parsed.success ? parsed.data.saveToVault : false,
    });

    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể tổng hợp đề cương ôn thi lúc này.",
      },
      { status: 500 }
    );
  }
}
