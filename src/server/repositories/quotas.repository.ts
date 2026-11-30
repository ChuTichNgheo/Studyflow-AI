import { and, eq, lte, sql } from "drizzle-orm";
import {
  STORAGE_QUOTA_PERIOD,
  STORAGE_QUOTA_RESET_AT,
  getDailyQuotaWindow,
  getMonthlyQuotaWindow,
  getPlanQuotaLimit,
  type QuotaType,
  type UserPlan,
} from "@/config/ai-plans";
import type { PgDatabase, PgExecutor } from "@/db/pg";
import { workspaceQuotas, type WorkspaceQuota } from "@/db/pg/schema";

export interface QuotaReservationSpec {
  period: string;
  quotaType: QuotaType;
  quotaLimit: number;
  resetAt: Date;
  cost: number;
}

export interface QuotaSnapshotDTO {
  quotaType: QuotaType;
  period: string;
  used: number;
  limit: number;
  remaining: number;
  resetAt: string;
}

export interface AtomicQuotaReserveResult {
  allowed: boolean;
  snapshot: QuotaSnapshotDTO;
}

export interface WorkspaceQuotaSummaryDTO {
  plan: UserPlan;
  timezone: string;
  aiCreditsMonthly: QuotaSnapshotDTO;
  ocrMonthly: QuotaSnapshotDTO;
  aiRequestsDaily: QuotaSnapshotDTO;
  storageKb: QuotaSnapshotDTO;
}

export function toQuotaSnapshotDTO(
  row: Pick<
    WorkspaceQuota,
    "quotaType" | "period" | "used" | "quotaLimit" | "resetAt"
  >
): QuotaSnapshotDTO {
  return {
    quotaType: row.quotaType,
    period: row.period,
    used: row.used,
    limit: row.quotaLimit,
    remaining: Math.max(0, row.quotaLimit - row.used),
    resetAt: row.resetAt.toISOString(),
  };
}

/**
 * Concurrency-safe upsert ensuring the quota ledger row exists for (workspaceId, period, quotaType).
 * Never lowers an explicit custom limit; upgrades `quota_limit` if the user's plan grew.
 */
export async function ensureWorkspaceQuotaRowInWorkspace(
  db: PgExecutor,
  workspaceId: string,
  userId: string,
  spec: Pick<QuotaReservationSpec, "period" | "quotaType" | "quotaLimit" | "resetAt">
): Promise<WorkspaceQuota> {
  await db
    .insert(workspaceQuotas)
    .values({
      userId,
      workspaceId,
      period: spec.period,
      quotaType: spec.quotaType,
      used: 0,
      quotaLimit: spec.quotaLimit,
      resetAt: spec.resetAt,
    })
    .onConflictDoNothing({
      target: [
        workspaceQuotas.workspaceId,
        workspaceQuotas.period,
        workspaceQuotas.quotaType,
      ],
    });

  const [row] = await db
    .select()
    .from(workspaceQuotas)
    .where(
      and(
        eq(workspaceQuotas.workspaceId, workspaceId),
        eq(workspaceQuotas.period, spec.period),
        eq(workspaceQuotas.quotaType, spec.quotaType)
      )
    )
    .limit(1);

  if (!row) {
    throw new Error("Failed to ensure workspace quota row.");
  }

  // Upgrade limit if user upgraded plan mid-period
  if (row.quotaLimit < spec.quotaLimit) {
    const [upgraded] = await db
      .update(workspaceQuotas)
      .set({
        quotaLimit: spec.quotaLimit,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(workspaceQuotas.id, row.id),
          eq(workspaceQuotas.workspaceId, workspaceId)
        )
      )
      .returning();
    if (upgraded) return upgraded;
  }

  return row;
}

/**
 * Atomic single-statement quota reservation (SECURITY_TENANCY.md §3).
 * Guarantees zero race conditions even under N parallel requests by letting Postgres
 * evaluate `used + cost <= quota_limit` under a row-level lock during UPDATE.
 */
export async function reserveWorkspaceQuotaAtomic(
  db: PgExecutor,
  workspaceId: string,
  userId: string,
  spec: QuotaReservationSpec
): Promise<AtomicQuotaReserveResult> {
  const cost = Math.max(0, Math.trunc(spec.cost));

  await ensureWorkspaceQuotaRowInWorkspace(db, workspaceId, userId, {
    period: spec.period,
    quotaType: spec.quotaType,
    quotaLimit: spec.quotaLimit,
    resetAt: spec.resetAt,
  });

  if (cost === 0) {
    const [current] = await db
      .select()
      .from(workspaceQuotas)
      .where(
        and(
          eq(workspaceQuotas.workspaceId, workspaceId),
          eq(workspaceQuotas.period, spec.period),
          eq(workspaceQuotas.quotaType, spec.quotaType)
        )
      )
      .limit(1);

    return {
      allowed: true,
      snapshot: toQuotaSnapshotDTO(current!),
    };
  }

  const updated = await db
    .update(workspaceQuotas)
    .set({
      used: sql`${workspaceQuotas.used} + ${cost}`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(workspaceQuotas.workspaceId, workspaceId),
        eq(workspaceQuotas.period, spec.period),
        eq(workspaceQuotas.quotaType, spec.quotaType),
        lte(sql`${workspaceQuotas.used} + ${cost}`, workspaceQuotas.quotaLimit)
      )
    )
    .returning();

  if (updated[0]) {
    return {
      allowed: true,
      snapshot: toQuotaSnapshotDTO(updated[0]),
    };
  }

  const [current] = await db
    .select()
    .from(workspaceQuotas)
    .where(
      and(
        eq(workspaceQuotas.workspaceId, workspaceId),
        eq(workspaceQuotas.period, spec.period),
        eq(workspaceQuotas.quotaType, spec.quotaType)
      )
    )
    .limit(1);

  return {
    allowed: false,
    snapshot: current
      ? toQuotaSnapshotDTO(current)
      : {
          quotaType: spec.quotaType,
          period: spec.period,
          used: spec.quotaLimit,
          limit: spec.quotaLimit,
          remaining: 0,
          resetAt: spec.resetAt.toISOString(),
        },
  };
}

/**
 * Reserves both primary monthly bucket (`ai_credits_monthly` or `ocr_monthly`)
 * and daily anti-burst bucket (`ai_requests_daily`) atomically in one transaction.
 * If either bucket rejects, the transaction rolls back so neither bucket leaks usage.
 */
export async function reserveManagedQuotaBundleAtomic(
  db: PgDatabase,
  workspaceId: string,
  userId: string,
  bundle: {
    primary: QuotaReservationSpec;
    daily?: QuotaReservationSpec;
  }
): Promise<{
  allowed: boolean;
  deniedBucket?: QuotaType;
  primary: QuotaSnapshotDTO;
  daily?: QuotaSnapshotDTO;
}> {
  // Ensure rows exist outside rollback path so denial still reflects real DB rows
  await ensureWorkspaceQuotaRowInWorkspace(db, workspaceId, userId, bundle.primary);
  if (bundle.daily) {
    await ensureWorkspaceQuotaRowInWorkspace(db, workspaceId, userId, bundle.daily);
  }

  class QuotaDeniedRollback extends Error {
    readonly deniedBucket: QuotaType;
    readonly primary: QuotaSnapshotDTO;
    readonly daily?: QuotaSnapshotDTO;

    constructor(payload: {
      deniedBucket: QuotaType;
      primary: QuotaSnapshotDTO;
      daily?: QuotaSnapshotDTO;
    }) {
      super("QUOTA_DENIED_ROLLBACK");
      this.deniedBucket = payload.deniedBucket;
      this.primary = payload.primary;
      this.daily = payload.daily;
    }
  }

  try {
    const committed = await db.transaction(async (tx) => {
      const primaryRes = await reserveWorkspaceQuotaAtomic(
        tx,
        workspaceId,
        userId,
        bundle.primary
      );
      if (!primaryRes.allowed) {
        throw new QuotaDeniedRollback({
          deniedBucket: bundle.primary.quotaType,
          primary: primaryRes.snapshot,
        });
      }

      if (!bundle.daily) {
        return {
          allowed: true as const,
          primary: primaryRes.snapshot,
        };
      }

      const dailyRes = await reserveWorkspaceQuotaAtomic(
        tx,
        workspaceId,
        userId,
        bundle.daily
      );
      if (!dailyRes.allowed) {
        throw new QuotaDeniedRollback({
          deniedBucket: bundle.daily.quotaType,
          primary: {
            ...primaryRes.snapshot,
            used: Math.max(0, primaryRes.snapshot.used - bundle.primary.cost),
            remaining: Math.min(
              primaryRes.snapshot.limit,
              primaryRes.snapshot.remaining + bundle.primary.cost
            ),
          },
          daily: dailyRes.snapshot,
        });
      }

      return {
        allowed: true as const,
        primary: primaryRes.snapshot,
        daily: dailyRes.snapshot,
      };
    });

    return committed;
  } catch (err) {
    if (err instanceof QuotaDeniedRollback) {
      return {
        allowed: false,
        deniedBucket: err.deniedBucket,
        primary: err.primary,
        daily: err.daily,
      };
    }
    throw err;
  }
}

/**
 * Atomically refunds reserved quota (clamped at 0) when an AI upstream fails before returning output.
 */
export async function refundWorkspaceQuotaAtomic(
  db: PgExecutor,
  workspaceId: string,
  spec: { period: string; quotaType: QuotaType; cost: number }
): Promise<QuotaSnapshotDTO | null> {
  const cost = Math.max(0, Math.trunc(spec.cost));
  if (cost === 0) return null;

  const [updated] = await db
    .update(workspaceQuotas)
    .set({
      used: sql`GREATEST(0, ${workspaceQuotas.used} - ${cost})`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(workspaceQuotas.workspaceId, workspaceId),
        eq(workspaceQuotas.period, spec.period),
        eq(workspaceQuotas.quotaType, spec.quotaType)
      )
    )
    .returning();

  return updated ? toQuotaSnapshotDTO(updated) : null;
}

/**
 * Atomically reserves workspace media storage quota (`storage_kb`, period = `lifetime`).
 */
export async function reserveStorageQuotaAtomic(
  db: PgExecutor,
  workspaceId: string,
  userId: string,
  plan: UserPlan,
  sizeKb: number
): Promise<AtomicQuotaReserveResult> {
  return reserveWorkspaceQuotaAtomic(db, workspaceId, userId, {
    period: STORAGE_QUOTA_PERIOD,
    quotaType: "storage_kb",
    quotaLimit: getPlanQuotaLimit(plan, "storage_kb"),
    resetAt: STORAGE_QUOTA_RESET_AT,
    cost: Math.max(0, Math.trunc(sizeKb)),
  });
}

/**
 * Releases `storage_kb` back to the workspace ledger when a media object is deleted or rolled back.
 */
export async function releaseStorageQuotaAtomic(
  db: PgExecutor,
  workspaceId: string,
  sizeKb: number
): Promise<QuotaSnapshotDTO | null> {
  return refundWorkspaceQuotaAtomic(db, workspaceId, {
    period: STORAGE_QUOTA_PERIOD,
    quotaType: "storage_kb",
    cost: Math.max(0, Math.trunc(sizeKb)),
  });
}

/**
 * Reads (and initializes if needed) the current workspace quota ledger for UI & API responses.
 */
export async function getWorkspaceQuotaSummary(
  db: PgExecutor,
  workspaceId: string,
  userId: string,
  plan: UserPlan,
  timezone?: string | null,
  nowMs: number = Date.now()
): Promise<WorkspaceQuotaSummaryDTO> {
  const monthly = getMonthlyQuotaWindow(timezone, nowMs);
  const daily = getDailyQuotaWindow(timezone, nowMs);

  const [aiRow, ocrRow, dailyRow, storageRow] = await Promise.all([
    ensureWorkspaceQuotaRowInWorkspace(db, workspaceId, userId, {
      period: monthly.period,
      quotaType: "ai_credits_monthly",
      quotaLimit: getPlanQuotaLimit(plan, "ai_credits_monthly"),
      resetAt: monthly.resetAt,
    }),
    ensureWorkspaceQuotaRowInWorkspace(db, workspaceId, userId, {
      period: monthly.period,
      quotaType: "ocr_monthly",
      quotaLimit: getPlanQuotaLimit(plan, "ocr_monthly"),
      resetAt: monthly.resetAt,
    }),
    ensureWorkspaceQuotaRowInWorkspace(db, workspaceId, userId, {
      period: daily.period,
      quotaType: "ai_requests_daily",
      quotaLimit: getPlanQuotaLimit(plan, "ai_requests_daily"),
      resetAt: daily.resetAt,
    }),
    ensureWorkspaceQuotaRowInWorkspace(db, workspaceId, userId, {
      period: STORAGE_QUOTA_PERIOD,
      quotaType: "storage_kb",
      quotaLimit: getPlanQuotaLimit(plan, "storage_kb"),
      resetAt: STORAGE_QUOTA_RESET_AT,
    }),
  ]);

  return {
    plan,
    timezone: timezone || "Asia/Ho_Chi_Minh",
    aiCreditsMonthly: toQuotaSnapshotDTO(aiRow),
    ocrMonthly: toQuotaSnapshotDTO(ocrRow),
    aiRequestsDaily: toQuotaSnapshotDTO(dailyRow),
    storageKb: toQuotaSnapshotDTO(storageRow),
  };
}
