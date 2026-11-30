import { relations } from "drizzle-orm";
import {
  users,
  workspaces,
  workspaceQuotas,
  publicProfiles,
  aiUsageLogs,
  userAiKeys,
} from "./core";
import {
  userPreferences,
  fixedBlocks,
  goals,
  tasks,
  studySessions,
  chatMessages,
  pushSubscriptions,
  notificationLogs,
  subjects,
  subjectItems,
  graduationMilestones,
} from "./domain";

export const usersRelations = relations(users, ({ many }) => ({
  workspaces: many(workspaces),
  workspaceQuotas: many(workspaceQuotas),
  publicProfiles: many(publicProfiles),
  aiUsageLogs: many(aiUsageLogs),
  userAiKeys: many(userAiKeys),
}));

export const workspacesRelations = relations(workspaces, ({ one, many }) => ({
  user: one(users, {
    fields: [workspaces.userId],
    references: [users.id],
  }),
  preferences: one(userPreferences, {
    fields: [workspaces.id],
    references: [userPreferences.workspaceId],
  }),
  publicProfile: one(publicProfiles, {
    fields: [workspaces.id],
    references: [publicProfiles.workspaceId],
  }),
  quotas: many(workspaceQuotas),
  aiUsageLogs: many(aiUsageLogs),
  aiKeys: many(userAiKeys),
  fixedBlocks: many(fixedBlocks),
  goals: many(goals),
  tasks: many(tasks),
  studySessions: many(studySessions),
  chatMessages: many(chatMessages),
  pushSubscriptions: many(pushSubscriptions),
  notificationLogs: many(notificationLogs),
  subjects: many(subjects),
  subjectItems: many(subjectItems),
  graduationMilestones: many(graduationMilestones),
}));

export const workspaceQuotasRelations = relations(workspaceQuotas, ({ one }) => ({
  user: one(users, {
    fields: [workspaceQuotas.userId],
    references: [users.id],
  }),
  workspace: one(workspaces, {
    fields: [workspaceQuotas.workspaceId],
    references: [workspaces.id],
  }),
}));

export const publicProfilesRelations = relations(publicProfiles, ({ one }) => ({
  user: one(users, {
    fields: [publicProfiles.userId],
    references: [users.id],
  }),
  workspace: one(workspaces, {
    fields: [publicProfiles.workspaceId],
    references: [workspaces.id],
  }),
}));

export const aiUsageLogsRelations = relations(aiUsageLogs, ({ one }) => ({
  user: one(users, {
    fields: [aiUsageLogs.userId],
    references: [users.id],
  }),
  workspace: one(workspaces, {
    fields: [aiUsageLogs.workspaceId],
    references: [workspaces.id],
  }),
}));

export const userAiKeysRelations = relations(userAiKeys, ({ one }) => ({
  user: one(users, {
    fields: [userAiKeys.userId],
    references: [users.id],
  }),
  workspace: one(workspaces, {
    fields: [userAiKeys.workspaceId],
    references: [workspaces.id],
  }),
}));

export const userPreferencesRelations = relations(userPreferences, ({ one }) => ({
  user: one(users, {
    fields: [userPreferences.userId],
    references: [users.id],
  }),
  workspace: one(workspaces, {
    fields: [userPreferences.workspaceId],
    references: [workspaces.id],
  }),
}));

export const fixedBlocksRelations = relations(fixedBlocks, ({ one }) => ({
  user: one(users, {
    fields: [fixedBlocks.userId],
    references: [users.id],
  }),
  workspace: one(workspaces, {
    fields: [fixedBlocks.workspaceId],
    references: [workspaces.id],
  }),
}));

export const goalsRelations = relations(goals, ({ one, many }) => ({
  user: one(users, {
    fields: [goals.userId],
    references: [users.id],
  }),
  workspace: one(workspaces, {
    fields: [goals.workspaceId],
    references: [workspaces.id],
  }),
  tasks: many(tasks),
  studySessions: many(studySessions),
}));

export const tasksRelations = relations(tasks, ({ one, many }) => ({
  user: one(users, {
    fields: [tasks.userId],
    references: [users.id],
  }),
  workspace: one(workspaces, {
    fields: [tasks.workspaceId],
    references: [workspaces.id],
  }),
  goal: one(goals, {
    fields: [tasks.goalId],
    references: [goals.id],
  }),
  studySessions: many(studySessions),
}));

export const studySessionsRelations = relations(studySessions, ({ one }) => ({
  user: one(users, {
    fields: [studySessions.userId],
    references: [users.id],
  }),
  workspace: one(workspaces, {
    fields: [studySessions.workspaceId],
    references: [workspaces.id],
  }),
  task: one(tasks, {
    fields: [studySessions.taskId],
    references: [tasks.id],
  }),
  goal: one(goals, {
    fields: [studySessions.goalId],
    references: [goals.id],
  }),
}));

export const chatMessagesRelations = relations(chatMessages, ({ one }) => ({
  user: one(users, {
    fields: [chatMessages.userId],
    references: [users.id],
  }),
  workspace: one(workspaces, {
    fields: [chatMessages.workspaceId],
    references: [workspaces.id],
  }),
}));

export const pushSubscriptionsRelations = relations(
  pushSubscriptions,
  ({ one }) => ({
    user: one(users, {
      fields: [pushSubscriptions.userId],
      references: [users.id],
    }),
    workspace: one(workspaces, {
      fields: [pushSubscriptions.workspaceId],
      references: [workspaces.id],
    }),
  })
);

export const notificationLogsRelations = relations(
  notificationLogs,
  ({ one }) => ({
    user: one(users, {
      fields: [notificationLogs.userId],
      references: [users.id],
    }),
    workspace: one(workspaces, {
      fields: [notificationLogs.workspaceId],
      references: [workspaces.id],
    }),
  })
);

export const subjectsRelations = relations(subjects, ({ one, many }) => ({
  user: one(users, {
    fields: [subjects.userId],
    references: [users.id],
  }),
  workspace: one(workspaces, {
    fields: [subjects.workspaceId],
    references: [workspaces.id],
  }),
  items: many(subjectItems),
}));

export const subjectItemsRelations = relations(subjectItems, ({ one }) => ({
  user: one(users, {
    fields: [subjectItems.userId],
    references: [users.id],
  }),
  workspace: one(workspaces, {
    fields: [subjectItems.workspaceId],
    references: [workspaces.id],
  }),
  subject: one(subjects, {
    fields: [subjectItems.subjectId],
    references: [subjects.id],
  }),
}));

export const graduationMilestonesRelations = relations(
  graduationMilestones,
  ({ one }) => ({
    user: one(users, {
      fields: [graduationMilestones.userId],
      references: [users.id],
    }),
    workspace: one(workspaces, {
      fields: [graduationMilestones.workspaceId],
      references: [workspaces.id],
    }),
  })
);
