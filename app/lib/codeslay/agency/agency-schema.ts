import { sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { projects, users } from '../auth-billing/schema.ts';

export type InvitePermission = 'view' | 'comment' | 'visual_edit';
export type FeedbackStatus = 'open' | 'resolved';

export const agencies = sqliteTable('agencies', {
  id: text('id').primaryKey(),
  ownerUserId: text('owner_user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  agencyName: text('agency_name').notNull(),
  slug: text('slug').notNull().unique(),
  logoUrl: text('logo_url'),
  supportEmail: text('support_email'),
  customPortalDomain: text('custom_portal_domain').unique(),
  brandColor: text('brand_color'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const clientInvites = sqliteTable('client_invites', {
  id: text('id').primaryKey(),
  agencyId: text('agency_id')
    .notNull()
    .references(() => agencies.id, { onDelete: 'cascade' }),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  clientName: text('client_name').notNull(),
  clientEmail: text('client_email'),
  inviteToken: text('invite_token').notNull().unique(),
  permission: text('permission', { enum: ['view', 'comment', 'visual_edit'] })
    .notNull()
    .default('comment'),
  expiresAt: text('expires_at'),
  createdAt: text('created_at').notNull(),
});

export const clientFeedback = sqliteTable('client_feedback', {
  id: text('id').primaryKey(),
  inviteId: text('invite_id')
    .notNull()
    .references(() => clientInvites.id, { onDelete: 'cascade' }),
  projectId: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  targetOid: text('target_oid'),
  message: text('message').notNull(),
  status: text('status', { enum: ['open', 'resolved'] }).notNull().default('open'),
  createdAt: text('created_at').notNull(),
});

export type AgencyRow = typeof agencies.$inferSelect;
export type ClientInviteRow = typeof clientInvites.$inferSelect;
export type ClientFeedbackRow = typeof clientFeedback.$inferSelect;

export interface WhiteLabelPortalDto {
  agency: {
    name: string;
    logoUrl: string | null;
    supportEmail: string | null;
    customPortalDomain: string | null;
    brandColor?: string | null;
  };
  project: { id: string; title: string; liveSiteUrl: string | null };
  invite: { id: string; clientName: string; permission: InvitePermission; expiresAt: string | null };
  feedback: Array<{
    id: string;
    targetOid: string | null;
    message: string;
    status: FeedbackStatus;
    createdAt: string;
    clientName: string;
  }>;
}
