import crypto from "node:crypto";
import { existsSync } from "node:fs";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inArray } from "drizzle-orm";
import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "@/db/pg/schema";
import { signPublicCvUnlockToken } from "@/lib/crypto/pin";
import { ApiError } from "@/lib/http/errors";
import { deleteStorageObject } from "@/lib/storage/r2";
import { ensureUserAndDefaultWorkspace } from "@/server/auth/bootstrap";
import { insertChatMessageInWorkspace } from "@/server/repositories/chat-messages.repository";
import {
  getOrCreateGraduationMilestonesForWorkspace,
  updateGraduationMilestoneInWorkspace,
} from "@/server/repositories/graduation.repository";
import { getPublicProfileByWorkspace } from "@/server/repositories/public-profiles.repository";
import { createSubjectItemInWorkspace } from "@/server/repositories/subject-items.repository";
import { createSubjectInWorkspace } from "@/server/repositories/subjects.repository";
import { uploadWorkspaceMedia } from "@/server/services/media.service";
import {
  readPublicPortfolioAsset,
  resolvePublicPortfolioForVisitor,
  saveOwnerPublicProfile,
} from "@/server/services/public-portfolio.service";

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
  "Phase 8: Public CV /p/[slug] PII Firewall, Visibility, PIN & R2 Asset Proxy — Live Supabase + R2",
  () => {
    let sqlClient: postgres.Sql;
    let db: PostgresJsDatabase<typeof schema>;
    const createdUserIds: string[] = [];
    const uploadedAssetKeys: string[] = [];

    beforeAll(() => {
      sqlClient = postgres(DATABASE_URL!, {
        max: 3,
        prepare: false,
        max_pipeline: 1,
      });
      db = drizzle(sqlClient, { schema });
    });

    afterAll(async () => {
      for (const key of uploadedAssetKeys) {
        await deleteStorageObject(key).catch(() => undefined);
      }
      if (createdUserIds.length > 0) {
        await db
          .delete(schema.users)
          .where(inArray(schema.users.id, createdUserIds));
      }
      await sqlClient.end({ timeout: 5 });
    });

    it("enforces strict PII Firewall allowlist, 3 visibility modes, expiry, scrypt PIN gate, and zero-IDOR R2 asset proxy", async () => {
      const userAId = crypto.randomUUID();
      const userBId = crypto.randomUUID();
      createdUserIds.push(userAId, userBId);

      const secretEmail = `secret-pii-${userAId.slice(0, 8)}@private-domain.test`;
      const bootA = await ensureUserAndDefaultWorkspace(db, {
        id: userAId,
        email: secretEmail,
        fullName: "Nguyen Minh Khoi",
      });
      const bootB = await ensureUserAndDefaultWorkspace(db, {
        id: userBId,
        email: `other-user-${userBId.slice(0, 8)}@private-domain.test`,
        fullName: "User B",
      });

      const wsA = bootA.defaultWorkspace;
      const wsB = bootB.defaultWorkspace;

      // Seed sensitive private records that MUST NEVER leak into PublicPortfolioDTO
      await insertChatMessageInWorkspace(db, wsA.id, userAId, {
        role: "user",
        content: "SECRET_CHAT_MESSAGE_MUST_NEVER_LEAK_999",
      });

      const publicSubject = await createSubjectInWorkspace(db, wsA.id, userAId, {
        name: "Cấu trúc Dữ liệu & Giải thuật",
        code: "CS201",
        credits: 3,
        semester: "HK1 2026-2027",
        status: "completed",
        finalScore10: 9.2,
        lecturer: "SECRET_LECTURER_NAME_222",
        room: "SECRET_ROOM_C999",
        notes: "SECRET_PRIVATE_SUBJECT_NOTE_111",
        isPublic: true,
      });

      const hiddenSubject = await createSubjectInWorkspace(db, wsA.id, userAId, {
        name: "HIDDEN_SUBJECT_SECRET_444",
        credits: 3,
        semester: "HK1 2026-2027",
        status: "completed",
        finalScore10: 5.5,
        notes: "HIDDEN_SUBJECT_PRIVATE_NOTE_445",
        isPublic: false,
      });

      const milestones = await getOrCreateGraduationMilestonesForWorkspace(
        db,
        wsA.id,
        userAId,
        "student"
      );
      const publicMilestone = milestones[0];
      const hiddenMilestone = milestones[1];

      await updateGraduationMilestoneInWorkspace(db, wsA.id, publicMilestone.id, {
        currentValue: 40,
        notes: "SECRET_MILESTONE_PRIVATE_NOTE_555",
        isPublic: true,
      });
      await updateGraduationMilestoneInWorkspace(db, wsA.id, hiddenMilestone.id, {
        notes: "HIDDEN_MILESTONE_NOTE_556",
        isPublic: false,
      });

      // Upload 2 real images for User A (1 public proof, 1 hidden private proof) + 1 image for User B
      const samplePng = await sharp({
        create: {
          width: 40,
          height: 40,
          channels: 3,
          background: { r: 37, g: 99, b: 235 },
        },
      })
        .png()
        .toBuffer();

      const publicProofMedia = await uploadWorkspaceMedia(
        db,
        { userId: userAId, workspaceId: wsA.id, plan: "free" },
        { rawBytes: new Uint8Array(samplePng), category: "subjects" }
      );
      uploadedAssetKeys.push(publicProofMedia.assetKey);

      const hiddenProofMedia = await uploadWorkspaceMedia(
        db,
        { userId: userAId, workspaceId: wsA.id, plan: "free" },
        { rawBytes: new Uint8Array(samplePng), category: "subjects" }
      );
      uploadedAssetKeys.push(hiddenProofMedia.assetKey);

      const userBProofMedia = await uploadWorkspaceMedia(
        db,
        { userId: userBId, workspaceId: wsB.id, plan: "free" },
        { rawBytes: new Uint8Array(samplePng), category: "subjects" }
      );
      uploadedAssetKeys.push(userBProofMedia.assetKey);

      await createSubjectItemInWorkspace(db, wsA.id, userAId, {
        subjectId: publicSubject.id,
        category: "bonus_point",
        title: "Giải nhất bài tập thuật toán đồ thị",
        note: "SECRET_PROOF_PRIVATE_NOTE_666",
        aiSummary: "SECRET_AI_SUMMARY_FALLBACK_NOTE_667",
        scoreValue: "+1.0 giữa kỳ",
        tags: ["algorithms", "verified"],
        assetKey: publicProofMedia.assetKey,
        assetMimeType: publicProofMedia.mimeType,
        assetSizeBytes: publicProofMedia.sizeBytes,
        isPublic: true,
      });

      await createSubjectItemInWorkspace(db, wsA.id, userAId, {
        subjectId: publicSubject.id,
        category: "board_note",
        title: "HIDDEN_PROOF_TITLE_777",
        note: "HIDDEN_PROOF_PRIVATE_NOTE_778",
        assetKey: hiddenProofMedia.assetKey,
        assetMimeType: hiddenProofMedia.mimeType,
        assetSizeBytes: hiddenProofMedia.sizeBytes,
        isPublic: false,
      });

      const userBSubject = await createSubjectInWorkspace(db, wsB.id, userBId, {
        name: "User B Subject",
        isPublic: true,
      });
      await createSubjectItemInWorkspace(db, wsB.id, userBId, {
        subjectId: userBSubject.id,
        category: "resource",
        title: "User B Proof",
        assetKey: userBProofMedia.assetKey,
        assetMimeType: userBProofMedia.mimeType,
        assetSizeBytes: userBProofMedia.sizeBytes,
        isPublic: true,
      });

      const slugA = `p8-cv-${userAId.slice(0, 8)}`;

      // 1. Private mode returns not_found
      await saveOwnerPublicProfile(
        db,
        { userId: userAId, workspaceId: wsA.id },
        {
          slug: slugA,
          visibility: "private",
          displayName: "Nguyễn Minh Khôi",
          headline: "Full-stack & AI Student",
          bio: "Building verified software projects.",
          publicLinks: [{ label: "GitHub", url: "https://github.com/example" }],
          theme: "modern",
          pinEnabled: false,
        }
      );

      const privateRes = await resolvePublicPortfolioForVisitor(db, slugA);
      expect(privateRes.status).toBe("not_found");

      // 2. Public mode returns strict allowlist DTO with ZERO PII / hidden data leaks
      await saveOwnerPublicProfile(
        db,
        { userId: userAId, workspaceId: wsA.id },
        {
          slug: slugA,
          visibility: "public",
          displayName: "Nguyễn Minh Khôi",
          headline: "Full-stack & AI Student",
          bio: "Building verified software projects.",
          publicLinks: [{ label: "GitHub", url: "https://github.com/example" }],
          theme: "modern",
          pinEnabled: false,
        }
      );

      const publicRes = await resolvePublicPortfolioForVisitor(db, slugA, {
        incrementView: true,
      });
      expect(publicRes.status).toBe("ok");
      if (publicRes.status !== "ok") throw new Error("Expected ok");

      expect(publicRes.visibility).toBe("public");
      expect(publicRes.data.viewCount).toBe(1);
      expect(publicRes.data.subjects).toHaveLength(1);
      expect(publicRes.data.subjects[0].name).toBe("Cấu trúc Dữ liệu & Giải thuật");
      expect(publicRes.data.milestones).toHaveLength(1);
      expect(publicRes.data.milestones[0].key).toBe(publicMilestone.key);
      expect(publicRes.data.proofs).toHaveLength(1);
      expect(publicRes.data.proofs[0].imageUrl).toContain(
        `/api/public/cv/${slugA}/assets/`
      );

      // EXIT GATE PII FIREWALL ASSERTION: serialize entire DTO and prove ZERO sensitive leaks
      const serializedDto = JSON.stringify(publicRes);
      const forbiddenTokens = [
        secretEmail,
        userAId,
        wsA.id,
        publicSubject.id,
        hiddenSubject.id,
        publicMilestone.id,
        hiddenMilestone.id,
        "SECRET_CHAT_MESSAGE_MUST_NEVER_LEAK_999",
        "SECRET_PRIVATE_SUBJECT_NOTE_111",
        "SECRET_LECTURER_NAME_222",
        "SECRET_ROOM_C999",
        "HIDDEN_SUBJECT_SECRET_444",
        "HIDDEN_SUBJECT_PRIVATE_NOTE_445",
        "SECRET_MILESTONE_PRIVATE_NOTE_555",
        "HIDDEN_MILESTONE_NOTE_556",
        "SECRET_PROOF_PRIVATE_NOTE_666",
        "SECRET_AI_SUMMARY_FALLBACK_NOTE_667",
        "HIDDEN_PROOF_TITLE_777",
        "HIDDEN_PROOF_PRIVATE_NOTE_778",
        "workspaces/",
        "pinHash",
      ];

      for (const secret of forbiddenTokens) {
        expect(serializedDto).not.toContain(secret);
      }

      // 3. Expired link returns not_found
      await saveOwnerPublicProfile(
        db,
        { userId: userAId, workspaceId: wsA.id },
        {
          slug: slugA,
          visibility: "public",
          displayName: "Nguyễn Minh Khôi",
          pinEnabled: false,
          expiresAt: new Date(Date.now() - 60_000).toISOString(),
        }
      );
      expect((await resolvePublicPortfolioForVisitor(db, slugA)).status).toBe(
        "not_found"
      );

      // 4. Unlisted + PIN Protection + Asset Proxy Protection (Zero-IDOR)
      await saveOwnerPublicProfile(
        db,
        { userId: userAId, workspaceId: wsA.id },
        {
          slug: slugA,
          visibility: "unlisted",
          displayName: "Nguyễn Minh Khôi",
          pinEnabled: true,
          pin: "202688",
          expiresAt: null,
        }
      );

      const lockedRes = await resolvePublicPortfolioForVisitor(db, slugA);
      expect(lockedRes.status).toBe("pin_required");
      expect(JSON.stringify(lockedRes)).not.toContain("Nguyễn Minh Khôi");

      const publicProofUuid = publicRes.data.proofs[0].proofToken;
      const hiddenProofUuid = hiddenProofMedia.assetKey
        .split("/")
        .pop()!
        .replace(/\.webp$/, "");
      const userBProofUuid = userBProofMedia.assetKey
        .split("/")
        .pop()!
        .replace(/\.webp$/, "");

      // Without unlock cookie, public asset proxy refuses even public proofs
      expect(
        await readPublicPortfolioAsset(db, slugA, publicProofUuid, null)
      ).toBeNull();

      // Sign valid unlock cookie for current pinHash
      const storedProfile = await getPublicProfileByWorkspace(db, wsA.id);
      expect(storedProfile?.pinHash).toMatch(/^scrypt\$/);
      const validCookie = signPublicCvUnlockToken({
        slug: slugA,
        pinHash: storedProfile!.pinHash!,
      });

      const unlockedRes = await resolvePublicPortfolioForVisitor(db, slugA, {
        unlockCookieToken: validCookie,
      });
      expect(unlockedRes.status).toBe("ok");

      // Public proof asset loads real WebP bytes from R2 when unlocked
      const readablePublic = await readPublicPortfolioAsset(
        db,
        slugA,
        publicProofUuid,
        validCookie
      );
      expect(readablePublic).not.toBeNull();
      expect(readablePublic?.contentType).toBe("image/webp");
      expect(readablePublic?.bytes.byteLength).toBeGreaterThan(20);
      expect(readablePublic?.visibility).toBe("unlisted");
      expect(readablePublic?.pinProtected).toBe(true);

      // Hidden proof (isPublic = false) is blocked even with valid unlock cookie
      expect(
        await readPublicPortfolioAsset(db, slugA, hiddenProofUuid, validCookie)
      ).toBeNull();

      // Cross-tenant asset (User B's R2 UUID requested under User A's slug) is blocked (Zero-IDOR)
      expect(
        await readPublicPortfolioAsset(db, slugA, userBProofUuid, validCookie)
      ).toBeNull();

      // Rotating PIN immediately invalidates old unlock cookie
      await saveOwnerPublicProfile(
        db,
        { userId: userAId, workspaceId: wsA.id },
        {
          slug: slugA,
          visibility: "unlisted",
          displayName: "Nguyễn Minh Khôi",
          pinEnabled: true,
          pin: "998877",
          expiresAt: null,
        }
      );
      expect(
        (
          await resolvePublicPortfolioForVisitor(db, slugA, {
            unlockCookieToken: validCookie,
          })
        ).status
      ).toBe("pin_required");

      // 5. Duplicate slug conflict (409) when User B tries to claim User A's slug
      try {
        await saveOwnerPublicProfile(
          db,
          { userId: userBId, workspaceId: wsB.id },
          {
            slug: slugA,
            visibility: "public",
            displayName: "User B",
            pinEnabled: false,
          }
        );
        expect.fail("Expected CONFLICT error for duplicate slug");
      } catch (err) {
        expect(err).toBeInstanceOf(ApiError);
        expect((err as ApiError).code).toBe("CONFLICT");
        expect((err as ApiError).status).toBe(409);
      }
    }, 30_000);
  }
);
