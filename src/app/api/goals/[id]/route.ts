import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { goals } from "@/db/schema";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const existing = db.select().from(goals).where(eq(goals.id, id)).get();
  if (!existing) {
    return NextResponse.json(
      { error: "Không tìm thấy mục tiêu" },
      { status: 404 }
    );
  }

  db.delete(goals).where(eq(goals.id, id)).run();
  return NextResponse.json({ deletedId: id });
}
