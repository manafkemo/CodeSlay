import { atom } from 'nanostores';
import type {
  AgencyRow,
  ClientFeedbackRow,
  InvitePermission,
  WhiteLabelPortalDto,
} from './agency-schema.ts';

export const agencyModalOpenAtom = atom<boolean>(false);

export function openAgencyModal(): void {
  agencyModalOpenAtom.set(true);
}

export function closeAgencyModal(): void {
  agencyModalOpenAtom.set(false);
}

export interface AgencyInviteItem {
  id: string;
  agencyId: string;
  projectId: string;
  projectTitle: string;
  clientName: string;
  clientEmail: string | null;
  inviteToken: string;
  permission: InvitePermission;
  portalUrl: string;
  expiresAt: string | null;
  createdAt: string;
}

export interface AgencyDashboardData {
  agency: AgencyRow | null;
  projects: Array<{ id: string; title: string }>;
  invites: AgencyInviteItem[];
  feedback: ClientFeedbackRow[];
}

export class AgencyClientError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number) {
    super(message);
    this.name = 'AgencyClientError';
    this.statusCode = statusCode;
  }
}

async function parseJson<T>(res: Response): Promise<T> {
  const payload = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new AgencyClientError(payload.error || `Request failed (${res.status})`, res.status);
  }
  return payload;
}

export async function fetchAgencyDashboard(): Promise<AgencyDashboardData> {
  const res = await fetch('/api/agency/invites', { credentials: 'include' });
  return parseJson<AgencyDashboardData>(res);
}

export async function saveAgencyProfileRequest(input: {
  agencyName: string;
  slug?: string;
  logoUrl?: string | null;
  supportEmail?: string | null;
  customPortalDomain?: string | null;
  brandColor?: string | null;
}): Promise<AgencyRow> {
  const res = await fetch('/api/agency/profile', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await parseJson<{ agency: AgencyRow }>(res);
  return data.agency;
}

export async function createClientInviteRequest(input: {
  projectId: string;
  clientName: string;
  clientEmail?: string | null;
  permission: InvitePermission;
}): Promise<AgencyInviteItem> {
  const res = await fetch('/api/agency/invites', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await parseJson<{ invite: AgencyInviteItem }>(res);
  return data.invite;
}

export async function revokeClientInviteRequest(inviteId: string): Promise<void> {
  const res = await fetch(`/api/agency/invites/${encodeURIComponent(inviteId)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  await parseJson<{ ok: boolean }>(res);
}

export async function fetchClientPortal(token: string): Promise<WhiteLabelPortalDto> {
  const res = await fetch(`/api/portal/${encodeURIComponent(token)}`);
  return parseJson<WhiteLabelPortalDto>(res);
}

export async function submitPortalFeedbackRequest(
  token: string,
  input: { targetOid?: string | null; message: string },
): Promise<WhiteLabelPortalDto['feedback'][number]> {
  const res = await fetch(`/api/portal/${encodeURIComponent(token)}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await parseJson<{ feedback: WhiteLabelPortalDto['feedback'][number] }>(res);
  return data.feedback;
}
