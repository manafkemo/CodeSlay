import { and, desc, eq } from 'drizzle-orm';
import { compressFilesSnapshot, decompressFilesSnapshot } from './compression.ts';
import { getDatabase, type DatabaseHandle } from './db.ts';
import { projects, type CloudProjectDetail, type CloudProjectSummary } from './schema.ts';

export class ProjectServiceError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'ProjectServiceError';
    this.status = status;
  }
}

/** List cloud projects belonging to `userId`, newest updated first. */
export async function listUserProjects(userId: string, handle?: DatabaseHandle): Promise<CloudProjectSummary[]> {
  const { db } = handle ?? (await getDatabase());
  const rows = db
    .select({
      id: projects.id,
      title: projects.title,
      updatedAt: projects.updatedAt,
      createdAt: projects.createdAt,
    })
    .from(projects)
    .where(eq(projects.userId, userId))
    .orderBy(desc(projects.updatedAt))
    .all();

  return rows;
}

/** Load a single cloud project owned by `userId` and decompress its file map. */
export async function getUserProjectById(
  userId: string,
  projectId: string,
  handle?: DatabaseHandle,
): Promise<CloudProjectDetail | null> {
  const { db } = handle ?? (await getDatabase());
  const row = db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
    .get();

  if (!row) {
    return null;
  }

  const files = await decompressFilesSnapshot(row.filesJson);

  return {
    id: row.id,
    title: row.title,
    files,
    updatedAt: row.updatedAt,
    createdAt: row.createdAt,
  };
}

/** Create or update a cloud project owned by `userId` with compressed files snapshot. */
export async function saveUserProject(
  userId: string,
  input: { id?: string; title?: string; files?: Record<string, unknown> },
  handle?: DatabaseHandle,
): Promise<CloudProjectSummary> {
  const title = (input.title || 'Untitled Project').trim().slice(0, 140) || 'Untitled Project';
  const files = input.files && typeof input.files === 'object' ? input.files : {};
  const compressed = await compressFilesSnapshot(files);
  const now = new Date().toISOString();
  const { db } = handle ?? (await getDatabase());

  if (input.id) {
    const existing = db.select().from(projects).where(eq(projects.id, input.id)).get();

    if (existing) {
      if (existing.userId !== userId) {
        throw new ProjectServiceError('You do not have access to this project.', 403);
      }

      db.update(projects)
        .set({ title, filesJson: compressed, updatedAt: now })
        .where(and(eq(projects.id, input.id), eq(projects.userId, userId)))
        .run();

      return { id: existing.id, title, updatedAt: now, createdAt: existing.createdAt };
    }
  }

  const projectId = input.id?.trim() || crypto.randomUUID();
  db.insert(projects)
    .values({
      id: projectId,
      userId,
      title,
      filesJson: compressed,
      updatedAt: now,
      createdAt: now,
    })
    .run();

  return { id: projectId, title, updatedAt: now, createdAt: now };
}

/** Delete a cloud project owned by `userId`. */
export async function deleteUserProject(
  userId: string,
  projectId: string,
  handle?: DatabaseHandle,
): Promise<boolean> {
  const { db } = handle ?? (await getDatabase());
  const existing = db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
    .get();

  if (!existing) {
    return false;
  }

  db.delete(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
    .run();

  return true;
}
