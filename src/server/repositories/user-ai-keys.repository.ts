import { and, desc, eq } from "drizzle-orm";
import type { PgExecutor } from "@/db/pg";
import {
  userAiKeys,
  type AI_KEY_PROVIDERS,
  type UserAiKey,
} from "@/db/pg/schema";

export type AiKeyProvider = (typeof AI_KEY_PROVIDERS)[number];

/**
 * Public-safe DTO for BYOK keys — strictly excludes `encryptedKey`, `iv`, `authTag`.
 */
export interface SafeUserAiKeyDTO {
  id: string;
  provider: AiKeyProvider;
  label: string | null;
  maskedLast4: string;
  isActive: boolean;
  keyVersion: number;
  lastVerifiedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Internal server-only secret record used solely by `ai-guard.service.ts` to decrypt BYOK.
 */
export interface ActiveWorkspaceAiKeySecret {
  id: string;
  provider: AiKeyProvider;
  encryptedKey: string;
  iv: string;
  authTag: string;
  keyVersion: number;
  maskedLast4: string;
}

export interface UpsertWorkspaceAiKeyInput {
  provider: AiKeyProvider;
  label?: string | null;
  encryptedKey: string;
  iv: string;
  authTag: string;
  keyVersion: number;
  maskedLast4: string;
  isActive?: boolean;
  lastVerifiedAt?: Date | null;
}

export function toSafeUserAiKeyDTO(
  row: Pick<
    UserAiKey,
    | "id"
    | "provider"
    | "label"
    | "maskedLast4"
    | "isActive"
    | "keyVersion"
    | "lastVerifiedAt"
    | "lastUsedAt"
    | "createdAt"
    | "updatedAt"
  >
): SafeUserAiKeyDTO {
  return {
    id: row.id,
    provider: row.provider,
    label: row.label,
    maskedLast4: row.maskedLast4,
    isActive: row.isActive,
    keyVersion: row.keyVersion,
    lastVerifiedAt: row.lastVerifiedAt ? row.lastVerifiedAt.toISOString() : null,
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listWorkspaceAiKeys(
  db: PgExecutor,
  workspaceId: string
): Promise<SafeUserAiKeyDTO[]> {
  const rows = await db
    .select({
      id: userAiKeys.id,
      provider: userAiKeys.provider,
      label: userAiKeys.label,
      maskedLast4: userAiKeys.maskedLast4,
      isActive: userAiKeys.isActive,
      keyVersion: userAiKeys.keyVersion,
      lastVerifiedAt: userAiKeys.lastVerifiedAt,
      lastUsedAt: userAiKeys.lastUsedAt,
      createdAt: userAiKeys.createdAt,
      updatedAt: userAiKeys.updatedAt,
    })
    .from(userAiKeys)
    .where(eq(userAiKeys.workspaceId, workspaceId))
    .orderBy(desc(userAiKeys.updatedAt));

  return rows.map(toSafeUserAiKeyDTO);
}

export async function getActiveWorkspaceAiKeySecret(
  db: PgExecutor,
  workspaceId: string,
  provider: AiKeyProvider = "google_gemini"
): Promise<ActiveWorkspaceAiKeySecret | null> {
  const [row] = await db
    .select({
      id: userAiKeys.id,
      provider: userAiKeys.provider,
      encryptedKey: userAiKeys.encryptedKey,
      iv: userAiKeys.iv,
      authTag: userAiKeys.authTag,
      keyVersion: userAiKeys.keyVersion,
      maskedLast4: userAiKeys.maskedLast4,
    })
    .from(userAiKeys)
    .where(
      and(
        eq(userAiKeys.workspaceId, workspaceId),
        eq(userAiKeys.provider, provider),
        eq(userAiKeys.isActive, true)
      )
    )
    .limit(1);

  return row ?? null;
}

export async function upsertWorkspaceAiKey(
  db: PgExecutor,
  workspaceId: string,
  userId: string,
  input: UpsertWorkspaceAiKeyInput
): Promise<SafeUserAiKeyDTO> {
  const now = new Date();
  const [row] = await db
    .insert(userAiKeys)
    .values({
      userId,
      workspaceId,
      provider: input.provider,
      label: input.label ?? null,
      encryptedKey: input.encryptedKey,
      iv: input.iv,
      authTag: input.authTag,
      keyVersion: input.keyVersion,
      maskedLast4: input.maskedLast4,
      isActive: input.isActive ?? true,
      lastVerifiedAt: input.lastVerifiedAt ?? null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [userAiKeys.workspaceId, userAiKeys.provider],
      set: {
        userId,
        label: input.label ?? null,
        encryptedKey: input.encryptedKey,
        iv: input.iv,
        authTag: input.authTag,
        keyVersion: input.keyVersion,
        maskedLast4: input.maskedLast4,
        isActive: input.isActive ?? true,
        lastVerifiedAt: input.lastVerifiedAt ?? null,
        updatedAt: now,
      },
    })
    .returning({
      id: userAiKeys.id,
      provider: userAiKeys.provider,
      label: userAiKeys.label,
      maskedLast4: userAiKeys.maskedLast4,
      isActive: userAiKeys.isActive,
      keyVersion: userAiKeys.keyVersion,
      lastVerifiedAt: userAiKeys.lastVerifiedAt,
      lastUsedAt: userAiKeys.lastUsedAt,
      createdAt: userAiKeys.createdAt,
      updatedAt: userAiKeys.updatedAt,
    });

  return toSafeUserAiKeyDTO(row);
}

export async function updateWorkspaceAiKeyState(
  db: PgExecutor,
  workspaceId: string,
  provider: AiKeyProvider,
  patch: {
    isActive?: boolean;
    label?: string | null;
    lastVerifiedAt?: Date | null;
    lastUsedAt?: Date | null;
  }
): Promise<SafeUserAiKeyDTO | null> {
  const updateFields: Partial<typeof userAiKeys.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (typeof patch.isActive === "boolean") {
    updateFields.isActive = patch.isActive;
  }
  if (patch.label !== undefined) {
    updateFields.label = patch.label;
  }
  if (patch.lastVerifiedAt !== undefined) {
    updateFields.lastVerifiedAt = patch.lastVerifiedAt;
  }
  if (patch.lastUsedAt !== undefined) {
    updateFields.lastUsedAt = patch.lastUsedAt;
  }

  const [updated] = await db
    .update(userAiKeys)
    .set(updateFields)
    .where(
      and(
        eq(userAiKeys.workspaceId, workspaceId),
        eq(userAiKeys.provider, provider)
      )
    )
    .returning({
      id: userAiKeys.id,
      provider: userAiKeys.provider,
      label: userAiKeys.label,
      maskedLast4: userAiKeys.maskedLast4,
      isActive: userAiKeys.isActive,
      keyVersion: userAiKeys.keyVersion,
      lastVerifiedAt: userAiKeys.lastVerifiedAt,
      lastUsedAt: userAiKeys.lastUsedAt,
      createdAt: userAiKeys.createdAt,
      updatedAt: userAiKeys.updatedAt,
    });

  return updated ? toSafeUserAiKeyDTO(updated) : null;
}

export async function touchWorkspaceAiKeyLastUsed(
  db: PgExecutor,
  workspaceId: string,
  provider: AiKeyProvider = "google_gemini"
): Promise<void> {
  await db
    .update(userAiKeys)
    .set({
      lastUsedAt: new Date(),
    })
    .where(
      and(
        eq(userAiKeys.workspaceId, workspaceId),
        eq(userAiKeys.provider, provider)
      )
    );
}

export async function deleteWorkspaceAiKey(
  db: PgExecutor,
  workspaceId: string,
  provider: AiKeyProvider
): Promise<boolean> {
  const deleted = await db
    .delete(userAiKeys)
    .where(
      and(
        eq(userAiKeys.workspaceId, workspaceId),
        eq(userAiKeys.provider, provider)
      )
    )
    .returning({ id: userAiKeys.id });

  return deleted.length > 0;
}
