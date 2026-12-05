// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authUserAtom } from '~/lib/codeslay/auth-billing/auth-store';
import { closePublishModal, currentDeploymentAtom, openPublishModal } from '~/lib/codeslay/deploy/deploy-client';
import { PublishModal } from './PublishModal';

vi.mock('react-toastify', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

describe('PublishModal', () => {
  beforeEach(() => {
    authUserAtom.set(null);
    currentDeploymentAtom.set(null);
    closePublishModal();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    closePublishModal();
  });

  it('prompts unauthenticated users to sign in before publishing', () => {
    openPublishModal();
    render(<PublishModal localKey="chat-1" title="My Demo" files={{}} />);

    expect(screen.getByText('Publish Site')).toBeTruthy();
    expect(screen.getByText('Sign In to Publish')).toBeTruthy();
  });

  it('publishes site and connects a custom domain when authenticated', async () => {
    authUserAtom.set({
      id: 'user-1',
      email: 'pro@codeslay.dev',
      name: 'Pro Builder',
      plan: 'pro',
      creditsBalance: 100,
      createdAt: '2026-12-01T00:00:00.000Z',
    });

    const deploymentDto = {
      id: 'dep-1',
      projectId: 'chat-1',
      slug: 'my-demo',
      title: 'My Demo',
      customDomain: null,
      domainVerified: false,
      version: 1,
      liveUrl: 'https://my-demo.codeslay.site',
      previewUrl: '/sites/my-demo/',
      publishedAt: '2026-12-03T00:00:00.000Z',
      updatedAt: '2026-12-03T00:00:00.000Z',
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url === '/api/deploy/chat-1' && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify({ deployment: null }), { status: 200 });
      }

      if (url === '/api/deploy' && init?.method === 'POST') {
        return new Response(JSON.stringify({ deployment: deploymentDto, filesCount: 1 }), { status: 200 });
      }

      if (url === '/api/deploy/chat-1/domain' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            deployment: { ...deploymentDto, customDomain: 'app.acme.com', domainVerified: true },
            dns: { verified: true, cnameTarget: 'cname.codeslay.site', resolvedCnames: ['cname.codeslay.site'] },
          }),
          { status: 200 },
        );
      }

      return new Response('{}', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);
    openPublishModal();

    render(
      <PublishModal
        localKey="chat-1"
        title="My Demo"
        files={{ 'index.html': { type: 'file', content: '<h1>Hello</h1>' } }}
      />,
    );

    const publishBtn = await screen.findByRole('button', { name: /Publish Site/i });
    fireEvent.click(publishBtn);

    await waitFor(() => {
      expect(screen.getByText('https://my-demo.codeslay.site')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Custom Domain/i }));
    const domainInput = screen.getByLabelText('Custom domain');
    fireEvent.change(domainInput, { target: { value: 'app.acme.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Verify & Connect Domain/i }));

    await waitFor(() => {
      expect(screen.getByText('Verified')).toBeTruthy();
    });
  });
});
