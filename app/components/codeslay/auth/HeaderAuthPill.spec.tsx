import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HeaderAuthPill } from './HeaderAuthPill';
import { authUserAtom, cloudProjectsAtom } from '~/lib/codeslay/auth-billing/auth-store';

describe('HeaderAuthPill & AuthModal', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    authUserAtom.set(null);
    cloudProjectsAtom.set([]);
  });

  it('shows Sign In / Get Started when logged out and completes registration with 0 credits', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();

      if (url.includes('/api/auth/me')) {
        return Response.json({ user: null });
      }

      if (url.includes('/api/auth/register')) {
        return Response.json(
          {
            user: {
              id: 'user-1',
              email: 'dev@codeslay.dev',
              name: 'Manaf',
              plan: 'none',
              creditsBalance: 0,
              createdAt: '2026-12-03T00:00:00Z',
            },
          },
          { status: 201 },
        );
      }

      if (url.includes('/api/projects')) {
        return Response.json({ projects: [{ id: 'proj-1', title: 'Landing Page', updatedAt: '2026', createdAt: '2026' }] });
      }

      return Response.json({});
    });

    vi.stubGlobal('fetch', fetchMock);

    render(<HeaderAuthPill />);

    const trigger = await screen.findByRole('button', { name: /Sign In \/ Get Started/i });
    fireEvent.click(trigger);

    fireEvent.change(screen.getByPlaceholderText('Your name'), { target: { value: 'Manaf' } });
    fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'dev@codeslay.dev' } });
    fireEvent.change(screen.getByPlaceholderText('At least 6 characters'), { target: { value: 'secret123' } });

    const submitBtn = screen
      .getAllByRole('button', { name: /^Create Account$/i })
      .find((btn) => btn.getAttribute('type') === 'submit');
    fireEvent.click(submitBtn!);

    await waitFor(() => {
      expect(screen.getByText('Manaf')).toBeDefined();
      expect(screen.getByText('0 credits')).toBeDefined();
    });
  });
});
