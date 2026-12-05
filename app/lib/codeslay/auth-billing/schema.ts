import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export type UserPlan = 'none' | 'pro' | 'agency';
export type CreditReason = 'ai_generation' | 'visual_llm_batch' | 'rollback_refund' | 'admin_topup';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: text('name').notNull(),
  plan: text('plan', { enum: ['none', 'pro', 'agency'] }).notNull().default('none'),
  creditsBalance: integer('credits_balance').notNull().default(0),
  createdAt: text('created_at').notNull(),
});

export const projects = sqliteTable('projects', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  filesJson: text('files_json').notNull(),
  updatedAt: text('updated_at').notNull(),
  createdAt: text('created_at').notNull(),
});

export const projectSnapshots = sqliteTable('project_snapshots', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  label: text('label').notNull(),
  filesJson: text('files_json').notNull(),
  creditsSpent: integer('credits_spent').notNull().default(0),
  refunded: integer('refunded', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull(),
});

export const creditLedger = sqliteTable('credit_ledger', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  projectId: text('project_id'),
  delta: integer('delta').notNull(),
  reason: text('reason', {
    enum: ['ai_generation', 'visual_llm_batch', 'rollback_refund', 'admin_topup'],
  }).notNull(),
  createdAt: text('created_at').notNull(),
});

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
export type ProjectRow = typeof projects.$inferSelect;
export type ProjectSnapshotRow = typeof projectSnapshots.$inferSelect;
export type CreditLedgerRow = typeof creditLedger.$inferSelect;

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  plan: UserPlan;
  creditsBalance: number;
  createdAt: string;
}

export interface CloudProjectSummary {
  id: string;
  title: string;
  updatedAt: string;
  createdAt: string;
}

export interface CloudProjectDetail extends CloudProjectSummary {
  files: Record<string, unknown>;
}
