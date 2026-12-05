// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WhiteLabelPortalView } from './WhiteLabelPortalView';

describe('WhiteLabelPortalView', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('sets agency document title, hides all CodeSlay branding, and submits client feedback', async () => {
    const portalPayload = {
      agency: {
        name: 'Vanguard Studio',
        logoUrl: 'https://vanguard.example/logo.svg',
        supportEmail: 'care@vanguard.example',
        customPortalDomain: 'portal.vanguard.example',
        brandColor: '#7C3AED',
      },
      project: {
        id: 'proj-1',
        title: 'Storefront Redesign',
        liveSiteUrl: '/sites/storefront-redesign/',
      },
      invite: {
        id: 'inv-1',
        clientName: 'Dana Lee',
        permission: 'comment' as const,
        expiresAt: null,
      },
      feedback: [],
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url === '/api/portal/tok-123' && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify(portalPayload), { status: 200 });
      }

      if (url === '/api/portal/tok-123/feedback' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            feedback: {
              id: 'fb-1',
              targetOid: null,
              message: 'Please brighten the hero CTA.',
              status: 'open',
              createdAt: '2026-12-03T00:00:00.000Z',
              clientName: 'Dana Lee',
            },
          }),
          { status: 201 },
        );
      }

      return new Response('{}', { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);
    render(<WhiteLabelPortalView token="tok-123" />);

    await waitFor(() => {
      expect(screen.getByText('Vanguard Studio')).toBeTruthy();
      expect(screen.getByText('Storefront Redesign')).toBeTruthy();
      expect(document.title).toBe('Vanguard Studio — Storefront Redesign');
    });

    expect(document.body.innerHTML.toLowerCase()).not.toContain('codeslay');
    expect(screen.getByText('Support').getAttribute('href')).toBe('mailto:care@vanguard.example');
    expect(screen.getByRole('button', { name: 'Submit Feedback' }).getAttribute('style')).toContain('rgb(124, 58, 237)');

    fireEvent.change(screen.getByLabelText('Feedback message'), {
      target: { value: 'Please brighten the hero CTA.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Feedback' }));

    await waitFor(() => {
      expect(screen.getByText('Please brighten the hero CTA.')).toBeTruthy();
    });
  });
});
