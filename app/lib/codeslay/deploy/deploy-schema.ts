import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { projects, users } from '../auth-billing/schema.ts';

export const deployments = sqliteTable('deployments', {
  id: text('id').primaryKey(),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  customDomain: text('custom_domain').unique(),
  domainVerified: integer('domain_verified', { mode: 'boolean' }).notNull().default(false),
  version: integer('version').notNull().default(1),
  publishedAt: text('published_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export type DeploymentRow = typeof deployments.$inferSelect;
export type NewDeploymentRow = typeof deployments.$inferInsert;

export interface DeploymentPublicDto {
  id: string;
  projectId: string;
  slug: string;
  title: string;
  customDomain: string | null;
  domainVerified: boolean;
  version: number;
  liveUrl: string;
  previewUrl: string;
  publishedAt: string;
  updatedAt: string;
}
