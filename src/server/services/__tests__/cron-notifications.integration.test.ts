import crypto from "node:crypto";
import { existsSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { inArray } from "drizzle-orm";
import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "@/db/pg/schema";
import {
  GET as getRemindersRoute,
  POST as postRemindersRoute,
} from "@/app/api/cron/reminders/route";
import { GET as getDailyBriefRoute } from "@/app/api/cron/daily-brief/route";
import { GET as getEveningCheckinRoute } from "@/app/api/cron/evening-checkin/route";
import { fromVNDateTime, MINUTE_MS } from "@/lib/scheduler/timezone";
import { ensureUserAndDefaultWorkspace } from "@/server/auth/bootstrap";
import { createFixedBlockInWorkspace } from "@/server/repositories/fixed-blocks.repository";
import { createGoalInWorkspace } from "@/server/repositories/goals.repository";
import { listRecentNotificationLogsByWorkspace } from "@/server/repositories/notification-logs.repository";
import { updatePreferencesByWorkspace } from "@/server/repositories/preferences.repository";
import {
  countActivePushSubscriptionsByWorkspace,
  deletePushSubscriptionByIdInWorkspace,
  listActivePushSubscriptionsByWorkspace,
  upsertPushSubscriptionInWorkspace,
} from "@/server/repositories/push-subscriptions.repository";
import { createSessionsBatchInWorkspace } from "@/server/repositories/sessions.repository";
import { createSubjectInWorkspace } from "@/server/repositories/subjects.repository";
import { createTaskInWorkspace } from "@/server/repositories/tasks.repository";
import {
  runDailyBriefCron,
  runEveningCheckinCron,
  runRemindersCron,
} from "@/server/services/cron-notifications.service";
import type { NotificationDispatcherDeps } from "@/server/services/notification-dispatcher.service";

if (existsSync(".env.local") && typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // Optional local env
  }
}

const DATABASE_URL = process.env.DATABASE_URL?.trim();
const describeLive = DATABASE_URL ? describe : describe.skip;

describeLive(
  "Phase 9: Cloud Cron Idempotency, Race Condition & Resend Email Fallback — Live Supabase",
  () => {
    let sqlClient: postgres.Sql;
    let db: PostgresJsDatabase<typeof schema>;
    const createdUserIds: string[] = [];

    beforeAll(() => {
      sqlClient = postgres(DATABASE_URL!, {
        max: 4,
        prepare: false,
        max_pipeline: 1,
      });
      db = drizzle(sqlClient, { schema });
    });

    afterAll(async () => {
      if (createdUserIds.length > 0) {
        await db
          .delete(schema.users)
          .where(inArray(schema.users.id, createdUserIds));
      }
      await sqlClient.end({ timeout: 5 });
    });

    it("Exit Gate: fires exactly 1 notification per event when cron runs twice in the same minute or concurrently", async () => {
      const userId = crypto.randomUUID();
      createdUserIds.push(userId);

      const boot = await ensureUserAndDefaultWorkspace(db, {
        id: userId,
        email: `cron-race-${userId.slice(0, 8)}@studyflow.test`,
        fullName: "Cron Race Tester",
      });
      const ws = boot.defaultWorkspace;

      await updatePreferencesByWorkspace(db, ws.id, {
        remindBeforeMinutes: 15,
        morningBriefTime: "07:30",
        eveningCheckinTime: "21:30",
      });

      await upsertPushSubscriptionInWorkspace(db, ws.id, userId, {
        endpoint: `https://push.studyflow.test/sub/${ws.id}`,
        p256dh: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U",
        auth: "tBHItJI5svbpez7KI4CCXg",
        userAgent: "vitest-runner",
      });

      // Anchor test time: 2026-12-08 (Tuesday, dow=2) at 07:30 VN
      const nowMs = fromVNDateTime("2026-12-08", "07:30");

      const goal = await createGoalInWorkspace(db, ws.id, userId, {
        title: "Hoàn thành Phiên 9 Cron",
        deadlineAt: new Date(nowMs + 7 * 24 * 60 * 60 * 1000),
      });
      const task = await createTaskInWorkspace(db, ws.id, userId, {
        goalId: goal.id,
        title: "Kiểm thử Idempotency Cron",
        estimatedMinutes: 60,
        difficulty: "medium",
        orderIndex: 0,
      });

      // 1) Session starting in 10 minutes (within 15m reminder window)
      await createSessionsBatchInWorkspace(db, ws.id, userId, [
        {
          taskId: task.id,
          goalId: goal.id,
          startAt: new Date(nowMs + 10 * MINUTE_MS),
          endAt: new Date(nowMs + 70 * MINUTE_MS),
        },
      ]);

      // 2) Class starting in 25 minutes (07:55, Tuesday dow=2)
      await createSubjectInWorkspace(db, ws.id, userId, {
        name: "Hệ điều hành",
        room: "B204",
      });
      await createFixedBlockInWorkspace(db, ws.id, userId, {
        title: "Hệ điều hành",
        category: "class",
        isRecurring: true,
        dayOfWeek: 2,
        specificDate: null,
        startTime: "07:55",
        endTime: "10:00",
      });

      // 3) One-off Campus/DRL event starting in 30 minutes (08:00 on 2026-12-08)
      await createFixedBlockInWorkspace(db, ws.id, userId, {
        title: "Hội thảo AI Sinh viên LHU (+5 ĐRL)",
        category: "busy_once",
        isRecurring: false,
        dayOfWeek: null,
        specificDate: "2026-12-08",
        startTime: "08:00",
        endTime: "10:00",
      });

      const webPushSpy = vi.fn().mockResolvedValue({
        sentDevices: 1,
        failedDevices: 0,
        totalSubscribers: 1,
        vapidReady: true,
      });
      const emailSpy = vi.fn().mockResolvedValue({
        configured: true,
        sent: true,
        providerMessageId: "should-not-be-called",
        statusCode: 200,
        errorReason: null,
      });
      const deps: NotificationDispatcherDeps = {
        webPushSender: webPushSpy,
        emailSender: emailSpy,
        isEmailConfigured: () => true,
      };

      // Fire 2 CONCURRENT reminder runs at the exact same millisecond
      const [race1, race2] = await Promise.all([
        runRemindersCron(db, {
          nowMs,
          workspaceId: ws.id,
          skipAi: true,
          deps,
        }),
        runRemindersCron(db, {
          nowMs,
          workspaceId: ws.id,
          skipAi: true,
          deps,
        }),
      ]);

      // Fire a 3rd run immediately after in the exact same minute
      const repeatRun = await runRemindersCron(db, {
        nowMs: nowMs + 10_000,
        workspaceId: ws.id,
        skipAi: true,
        deps,
      });

      // Exactly 3 unique notifications (session_reminder, class_prep, event_prep) across ALL 3 runs
      const totalPushSent =
        race1.sentWebPush + race2.sentWebPush + repeatRun.sentWebPush;
      expect(totalPushSent).toBe(3);
      expect(repeatRun.dispatched).toBe(0);
      expect(webPushSpy).toHaveBeenCalledTimes(3);
      expect(emailSpy).not.toHaveBeenCalled();

      // Verify Daily Brief: 2 concurrent runs at 07:30 + 1 repeat at 07:45 -> exactly 1 sent
      const [briefA, briefB] = await Promise.all([
        runDailyBriefCron(db, { nowMs, workspaceId: ws.id, skipAi: true, deps }),
        runDailyBriefCron(db, { nowMs, workspaceId: ws.id, skipAi: true, deps }),
      ]);
      const briefAt0745 = await runDailyBriefCron(db, {
        nowMs: nowMs + 15 * MINUTE_MS,
        workspaceId: ws.id,
        skipAi: true,
        deps,
      });

      expect(briefA.sentWebPush + briefB.sentWebPush + briefAt0745.sentWebPush).toBe(1);
      expect(briefAt0745.skippedDuplicate).toBe(1);

      // Next day at 07:30 VN -> sends fresh daily brief
      const briefNextDay = await runDailyBriefCron(db, {
        nowMs: fromVNDateTime("2026-12-09", "07:30"),
        workspaceId: ws.id,
        skipAi: true,
        deps,
      });
      expect(briefNextDay.sentWebPush).toBe(1);

      // Evening check-in at 21:30 VN -> 2 runs in same minute -> exactly 1 sent
      const eveningMs = fromVNDateTime("2026-12-08", "21:30");
      const [ev1, ev2] = await Promise.all([
        runEveningCheckinCron(db, {
          nowMs: eveningMs,
          workspaceId: ws.id,
          skipAi: true,
          deps,
        }),
        runEveningCheckinCron(db, {
          nowMs: eveningMs,
          workspaceId: ws.id,
          skipAi: true,
          deps,
        }),
      ]);
      expect(ev1.sentWebPush + ev2.sentWebPush).toBe(1);

      // Verify DB rows count: 3 reminders + 2 daily briefs (Dec 8 & Dec 9) + 1 evening checkin = 6
      const logs = await listRecentNotificationLogsByWorkspace(db, ws.id, 20);
      expect(logs).toHaveLength(6);
      expect(logs.every((l) => l.channel === "web_push" && l.status === "sent")).toBe(true);
    }, 30_000);

    it("enforces Push -> Resend Email Digest -> In-App fallback matrix accurately", async () => {
      const userEmailOnlyId = crypto.randomUUID();
      const userPushFailedId = crypto.randomUUID();
      const userInAppOnlyId = crypto.randomUUID();
      createdUserIds.push(userEmailOnlyId, userPushFailedId, userInAppOnlyId);

      const emailOnlyAddr = `email-fallback-${userEmailOnlyId.slice(0, 8)}@studyflow.test`;
      const pushFailAddr = `push-fail-${userPushFailedId.slice(0, 8)}@studyflow.test`;

      const [bootEmailOnly, bootPushFailed, bootInAppOnly] = await Promise.all([
        ensureUserAndDefaultWorkspace(db, {
          id: userEmailOnlyId,
          email: emailOnlyAddr,
          fullName: "No Push User",
        }),
        ensureUserAndDefaultWorkspace(db, {
          id: userPushFailedId,
          email: pushFailAddr,
          fullName: "Expired Push User",
        }),
        ensureUserAndDefaultWorkspace(db, {
          id: userInAppOnlyId,
          email: `inapp-${userInAppOnlyId.slice(0, 8)}@studyflow.test`,
          fullName: "No Channels User",
        }),
      ]);

      const wsEmail = bootEmailOnly.defaultWorkspace;
      const wsPushFail = bootPushFailed.defaultWorkspace;
      const wsInApp = bootInAppOnly.defaultWorkspace;

      await upsertPushSubscriptionInWorkspace(db, wsPushFail.id, userPushFailedId, {
        endpoint: `https://push.studyflow.test/expired/${wsPushFail.id}`,
        p256dh: "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U",
        auth: "tBHItJI5svbpez7KI4CCXg",
      });

      const morningMs = fromVNDateTime("2026-12-10", "07:30");

      // 1) Workspace without Push subscriptions -> falls back to Resend Email Digest
      const emailSpy1 = vi.fn().mockResolvedValue({
        configured: true,
        sent: true,
        providerMessageId: "re_msg_1",
        statusCode: 200,
        errorReason: null,
      });
      const resEmail = await runDailyBriefCron(db, {
        nowMs: morningMs,
        workspaceId: wsEmail.id,
        skipAi: true,
        deps: {
          webPushSender: async () => ({
            sentDevices: 0,
            failedDevices: 0,
            totalSubscribers: 0,
            vapidReady: true,
          }),
          emailSender: emailSpy1,
          isEmailConfigured: () => true,
        },
      });

      expect(resEmail.sentEmail).toBe(1);
      expect(resEmail.sentWebPush).toBe(0);
      expect(emailSpy1).toHaveBeenCalledTimes(1);
      expect(emailSpy1.mock.calls[0][0].to).toBe(emailOnlyAddr);
      expect(emailSpy1.mock.calls[0][0].idempotencyKey).toBe(
        `${wsEmail.id}:morning:2026-12-10`
      );

      const emailLogs = await listRecentNotificationLogsByWorkspace(db, wsEmail.id, 5);
      expect(emailLogs[0]?.channel).toBe("email");
      expect(emailLogs[0]?.status).toBe("sent");

      // 2) Workspace whose Push fails (410 expired) -> cleans expired subscription & falls back to Email Digest
      const emailSpy2 = vi.fn().mockResolvedValue({
        configured: true,
        sent: true,
        providerMessageId: "re_msg_2",
        statusCode: 200,
        errorReason: null,
      });
      const resPushFail = await runDailyBriefCron(db, {
        nowMs: morningMs,
        workspaceId: wsPushFail.id,
        skipAi: true,
        deps: {
          webPushSender: async (exec, workspaceId) => {
            const subs = await listActivePushSubscriptionsByWorkspace(
              exec,
              workspaceId
            );
            for (const sub of subs) {
              await deletePushSubscriptionByIdInWorkspace(exec, workspaceId, sub.id);
            }
            return {
              sentDevices: 0,
              failedDevices: subs.length,
              totalSubscribers: subs.length,
              vapidReady: true,
            };
          },
          emailSender: emailSpy2,
          isEmailConfigured: () => true,
        },
      });

      expect(resPushFail.sentEmail).toBe(1);
      expect(emailSpy2).toHaveBeenCalledTimes(1);
      expect(emailSpy2.mock.calls[0][0].to).toBe(pushFailAddr);
      expect(await countActivePushSubscriptionsByWorkspace(db, wsPushFail.id)).toBe(0);

      const failLogs = await listRecentNotificationLogsByWorkspace(db, wsPushFail.id, 5);
      expect(failLogs[0]?.channel).toBe("email");
      expect(failLogs[0]?.status).toBe("sent");

      // 3) Workspace without Push and Resend unconfigured -> degrades gracefully to in_app
      const resInApp = await runDailyBriefCron(db, {
        nowMs: morningMs,
        workspaceId: wsInApp.id,
        skipAi: true,
        deps: {
          webPushSender: async () => ({
            sentDevices: 0,
            failedDevices: 0,
            totalSubscribers: 0,
            vapidReady: false,
          }),
          isEmailConfigured: () => false,
        },
      });

      expect(resInApp.sentInApp).toBe(1);
      expect(resInApp.failed).toBe(0);
      const inAppLogs = await listRecentNotificationLogsByWorkspace(db, wsInApp.id, 5);
      expect(inAppLogs[0]?.channel).toBe("in_app");
      expect(inAppLogs[0]?.status).toBe("sent");
    }, 30_000);

    it("protects /api/cron/* HTTP Route Handlers with CRON_SECRET and leaks zero PII/secrets", async () => {
      const prevSecret = process.env.CRON_SECRET;
      const testSecret = "cron-integration-secret-2026-xyz";
      process.env.CRON_SECRET = testSecret;

      try {
        // 1) Missing or wrong Authorization header -> 401 UNAUTHORIZED on all 3 routes
        for (const handler of [
          getRemindersRoute,
          postRemindersRoute,
          getDailyBriefRoute,
          getEveningCheckinRoute,
        ]) {
          const req = new Request("http://localhost:3000/api/cron/test", {
            method: "GET",
            headers: { Authorization: "Bearer wrong-secret" },
          });
          const res = await handler(req);
          expect(res.status).toBe(401);
          expect(res.headers.get("x-request-id")).toBeTruthy();
          const body = (await res.json()) as {
            ok: boolean;
            error: { code: string };
          };
          expect(body.ok).toBe(false);
          expect(body.error.code).toBe("UNAUTHORIZED");
          expect(JSON.stringify(body)).not.toContain(testSecret);
        }

        // 2) Valid Bearer CRON_SECRET on /api/cron/evening-checkin -> 200 OK envelope, zero PII
        const authorizedReq = new Request(
          "http://localhost:3000/api/cron/evening-checkin",
          {
            method: "GET",
            headers: { Authorization: `Bearer ${testSecret}` },
          }
        );
        const okRes = await getEveningCheckinRoute(authorizedReq);
        expect(okRes.status).toBe(200);
        expect(okRes.headers.get("x-request-id")).toBeTruthy();

        const rawJson = await okRes.text();
        expect(rawJson).not.toContain("@");
        expect(rawJson).not.toContain(testSecret);

        const parsed = JSON.parse(rawJson) as {
          ok: boolean;
          data: { job: string; workspacesScanned: number };
        };
        expect(parsed.ok).toBe(true);
        expect(parsed.data.job).toBe("evening_checkin");
        expect(typeof parsed.data.workspacesScanned).toBe("number");
      } finally {
        if (prevSecret === undefined) {
          delete process.env.CRON_SECRET;
        } else {
          process.env.CRON_SECRET = prevSecret;
        }
      }
    }, 30_000);
  }
);
