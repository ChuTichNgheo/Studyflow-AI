import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, getOrCreatePreferences } from "@/db";
import { userPreferences } from "@/db/schema";

const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

const updatePreferencesSchema = z.object({
  displayName: z.string().min(1).max(80).optional(),
  sleepStart: z.string().regex(hhmmRegex, "Định dạng HH:mm").optional(),
  sleepEnd: z.string().regex(hhmmRegex, "Định dạng HH:mm").optional(),
  preferredSlots: z
    .array(z.enum(["morning", "afternoon", "evening"]))
    .min(1)
    .optional(),
  defaultSessionMinutes: z.number().int().min(25).max(180).optional(),
  maxDailyStudyMinutes: z.number().int().min(60).max(720).optional(),
  breakMinutes: z.number().int().min(0).max(60).optional(),
  remindBeforeMinutes: z.number().int().min(1).max(120).optional(),
  morningBriefTime: z.string().regex(hhmmRegex, "Định dạng HH:mm").optional(),
  eveningCheckinTime: z.string().regex(hhmmRegex, "Định dạng HH:mm").optional(),
});

export async function GET() {
  const pref = await getOrCreatePreferences();
  return NextResponse.json({
    ...pref,
    preferredSlots: JSON.parse(pref.preferredSlotsJson),
  });
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();
    const parsed = updatePreferencesSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dữ liệu cấu hình không hợp lệ", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    await getOrCreatePreferences();
    const { preferredSlots, ...rest } = parsed.data;

    db.update(userPreferences)
      .set({
        ...rest,
        ...(preferredSlots
          ? { preferredSlotsJson: JSON.stringify(preferredSlots) }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(userPreferences.id, 1))
      .run();

    const updated = await getOrCreatePreferences();
    return NextResponse.json({
      ...updated,
      preferredSlots: JSON.parse(updated.preferredSlotsJson),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update preferences" },
      { status: 500 }
    );
  }
}
