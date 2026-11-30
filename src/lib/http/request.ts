import { z } from "zod";
import { notFoundError, validationError } from "./errors";

const uuidSchema = z.string().uuid();

export async function parseJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw validationError("Nội dung JSON yêu cầu không hợp lệ.");
  }
}

export function assertUuidParam(
  value: string | null | undefined,
  notFoundMessage = "Không tìm thấy tài nguyên yêu cầu."
): string {
  const parsed = uuidSchema.safeParse(value?.trim());
  if (!parsed.success) {
    throw notFoundError(notFoundMessage);
  }
  return parsed.data;
}
