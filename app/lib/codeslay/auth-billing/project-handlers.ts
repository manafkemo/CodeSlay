import type { DatabaseHandle } from './db.ts';
import {
  deleteUserProject,
  getUserProjectById,
  listUserProjects,
  ProjectServiceError,
  saveUserProject,
} from './projects.service.ts';
import { getSessionUserId } from './session.ts';

interface HandlerContext {
  env?: Record<string, string | undefined>;
  dbHandle?: DatabaseHandle;
}

function projectErrorResponse(error: unknown): Response {
  if (error instanceof ProjectServiceError) {
    return Response.json({ error: error.message }, { status: error.status });
  }

  return Response.json({ error: error instanceof Error ? error.message : 'Unexpected server error' }, { status: 500 });
}

export async function handleProjectsCollection(request: Request, ctx: HandlerContext = {}): Promise<Response> {
  try {
    const userId = await getSessionUserId(request, ctx.env);

    if (!userId) {
      return Response.json({ error: 'Authentication required.' }, { status: 401 });
    }

    if (request.method === 'GET') {
      const items = await listUserProjects(userId, ctx.dbHandle);
      return Response.json({ projects: items }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as {
        id?: string;
        title?: string;
        files?: Record<string, unknown>;
      };
      const project = await saveUserProject(userId, body, ctx.dbHandle);

      return Response.json({ project }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
    }

    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  } catch (error) {
    return projectErrorResponse(error);
  }
}

export async function handleProjectItem(
  request: Request,
  projectId: string,
  ctx: HandlerContext = {},
): Promise<Response> {
  try {
    const userId = await getSessionUserId(request, ctx.env);

    if (!userId) {
      return Response.json({ error: 'Authentication required.' }, { status: 401 });
    }

    if (!projectId) {
      return Response.json({ error: 'Project ID is required.' }, { status: 400 });
    }

    if (request.method === 'GET') {
      const project = await getUserProjectById(userId, projectId, ctx.dbHandle);
      return project
        ? Response.json({ project }, { headers: { 'Cache-Control': 'no-store' } })
        : Response.json({ error: 'Project not found.' }, { status: 404 });
    }

    if (request.method === 'PUT' || request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as { title?: string; files?: Record<string, unknown> };
      const project = await saveUserProject(userId, { ...body, id: projectId }, ctx.dbHandle);

      return Response.json({ project }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (request.method === 'DELETE') {
      const deleted = await deleteUserProject(userId, projectId, ctx.dbHandle);
      return deleted
        ? Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
        : Response.json({ error: 'Project not found.' }, { status: 404 });
    }

    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  } catch (error) {
    return projectErrorResponse(error);
  }
}
