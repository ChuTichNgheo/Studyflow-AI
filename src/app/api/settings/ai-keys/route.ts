import { z } from "zod";
import { getPgDb } from "@/db/pg";
import {
  buildByokAad,
  ByokCryptoError,
  encryptByokKey,
  isByokEncryptionConfigured,
} from "@/lib/crypto/byok";
import {
  aiUpstreamError,
  notFoundError,
  validationError,
} from "@/lib/http/errors";
import { parseJsonBody } from "@/lib/http/request";
import {
  errorResponse,
  getOrCreateRequestId,
  okResponse,
} from "@/lib/http/response";
import { requireWorkspaceContext } from "@/server/auth/workspace-context";
import { logEvent } from "@/server/logger";
import {
  deleteWorkspaceAiKey,
  listWorkspaceAiKeys,
  updateWorkspaceAiKeyState,
  upsertWorkspaceAiKey,
  type AiKeyProvider,
} from "@/server/repositories/user-ai-keys.repository";
import { verifyGeminiByokKey } from "@/server/services/ai-guard.service";
import { enforceAiRateLimit } from "@/server/services/rate-limit.service";

const ROUTE = "/api/settings/ai-keys";
const SUPPORTED_PROVIDERS = ["google_gemini"] as const;

const upsertKeySchema = z
  .object({
    provider: z.enum(SUPPORTED_PROVIDERS).default("google_gemini"),
    apiKey: z
      .string()
      .trim()
      .min(16, "API key quá ngắn (tối thiểu 16 ký tự).")
      .max(256, "API key quá dài (tối đa 256 ký tự)."),
    label: z.string().trim().max(60).nullable().optional(),
    verify: z.boolean().default(true),
  })
  .strict();

const patchKeySchema = z
  .object({
    provider: z.enum(SUPPORTED_PROVIDERS).default("google_gemini"),
    isActive: z.boolean().optional(),
    label: z.string().trim().max(60).nullable().optional(),
  })
  .strict();

const deleteQuerySchema = z.object({
  provider: z.enum(SUPPORTED_PROVIDERS).default("google_gemini"),
});

export async function GET(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const keys = await listWorkspaceAiKeys(getPgDb(), ctx.workspaceId);

    logEvent({
      level: "info",
      requestId,
      route: `GET ${ROUTE}`,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse(
      {
        encryptionConfigured: isByokEncryptionConfigured(),
        keys,
      },
      { requestId }
    );
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `GET ${ROUTE}`,
      startedAtMs,
    });
  }
}

export async function PUT(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    enforceAiRateLimit(ctx.userId, "byok_manage");

    if (!isByokEncryptionConfigured()) {
      throw aiUpstreamError(
        "Máy chủ chưa cấu hình BYOK_ENCRYPTION_KEY nên chưa thể lưu khóa mã hóa."
      );
    }

    const body = await parseJsonBody(request);
    const parsed = upsertKeySchema.safeParse(body);
    if (!parsed.success) {
      throw validationError(
        "Thông tin khóa BYOK không hợp lệ.",
        parsed.error.flatten()
      );
    }

    let lastVerifiedAt: Date | null = null;
    if (parsed.data.verify) {
      const check = await verifyGeminiByokKey(parsed.data.apiKey);
      lastVerifiedAt = check.verifiedAt;
    }

    let encrypted;
    try {
      encrypted = encryptByokKey(parsed.data.apiKey, {
        aad: buildByokAad(ctx.workspaceId, parsed.data.provider),
      });
    } catch (err) {
      if (err instanceof ByokCryptoError) {
        throw validationError(err.message);
      }
      throw err;
    }

    const saved = await upsertWorkspaceAiKey(
      getPgDb(),
      ctx.workspaceId,
      ctx.userId,
      {
        provider: parsed.data.provider,
        label: parsed.data.label ?? null,
        encryptedKey: encrypted.encryptedKey,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        keyVersion: encrypted.keyVersion,
        maskedLast4: encrypted.maskedLast4,
        isActive: true,
        lastVerifiedAt,
      }
    );

    logEvent({
      level: "info",
      requestId,
      route: `PUT ${ROUTE}`,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse({ key: saved }, { requestId });
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `PUT ${ROUTE}`,
      startedAtMs,
    });
  }
}

export async function PATCH(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const body = await parseJsonBody(request);
    const parsed = patchKeySchema.safeParse(body);
    if (!parsed.success) {
      throw validationError(
        "Dữ liệu cập nhật trạng thái BYOK không hợp lệ.",
        parsed.error.flatten()
      );
    }

    const updated = await updateWorkspaceAiKeyState(
      getPgDb(),
      ctx.workspaceId,
      parsed.data.provider as AiKeyProvider,
      {
        isActive: parsed.data.isActive,
        label: parsed.data.label,
      }
    );

    if (!updated) {
      throw notFoundError("Chưa có khóa BYOK tương ứng trong workspace này.");
    }

    logEvent({
      level: "info",
      requestId,
      route: `PATCH ${ROUTE}`,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse({ key: updated }, { requestId });
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `PATCH ${ROUTE}`,
      startedAtMs,
    });
  }
}

export async function DELETE(request: Request) {
  const requestId = getOrCreateRequestId(request);
  const startedAtMs = Date.now();
  try {
    const ctx = await requireWorkspaceContext(request);
    const { searchParams } = new URL(request.url);
    const parsed = deleteQuerySchema.safeParse({
      provider: searchParams.get("provider") || undefined,
    });
    if (!parsed.success) {
      throw validationError("Provider BYOK không hợp lệ.");
    }

    const deleted = await deleteWorkspaceAiKey(
      getPgDb(),
      ctx.workspaceId,
      parsed.data.provider as AiKeyProvider
    );

    if (!deleted) {
      throw notFoundError("Không tìm thấy khóa BYOK để xóa.");
    }

    logEvent({
      level: "info",
      requestId,
      route: `DELETE ${ROUTE}`,
      userId: ctx.userId,
      workspaceId: ctx.workspaceId,
      status: 200,
      latencyMs: Date.now() - startedAtMs,
    });

    return okResponse(
      { deleted: true, provider: parsed.data.provider },
      { requestId }
    );
  } catch (error) {
    return errorResponse(error, {
      requestId,
      route: `DELETE ${ROUTE}`,
      startedAtMs,
    });
  }
}
