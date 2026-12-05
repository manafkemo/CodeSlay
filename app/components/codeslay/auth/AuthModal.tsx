import { useStore } from '@nanostores/react';
import React, { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { Dialog, DialogDescription, DialogRoot, DialogTitle } from '~/components/ui/Dialog';
import {
  authModalModeAtom,
  authModalOpenAtom,
  closeAuthModal,
  loginAccount,
  registerAccount,
} from '~/lib/codeslay/auth-billing/auth-store';
import { classNames } from '~/utils/classNames';

export const AuthModal: React.FC = () => {
  const isOpen = useStore(authModalOpenAtom);
  const mode = useStore(authModalModeAtom);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setError(null);
  }, [mode, isOpen]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (mode === 'register') {
        const user = await registerAccount({ name: name.trim(), email: email.trim(), password });
        toast.success(`Welcome to CodeSlay, ${user.name}! Upgrade to Pro or Agency to add credits.`);
      } else {
        const user = await loginAccount({ email: email.trim(), password });
        toast.success(`Signed in as ${user.name} (${user.creditsBalance} credits).`);
      }

      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DialogRoot open={isOpen} onOpenChange={(open) => (!open ? closeAuthModal() : authModalOpenAtom.set(true))}>
      <Dialog
        onClose={closeAuthModal}
        onBackdrop={closeAuthModal}
        className="cs-modal-surface w-[420px] max-w-[92vw] rounded-xl border shadow-2xl"
      >
        <div className="p-5">
          <DialogTitle>
            <span className="i-ph:sparkle text-lg" style={{ color: 'var(--cs-brand-accent, #EC5D3D)' }} />
            <span style={{ color: 'var(--cs-text-primary, #141615)' }}>
              {mode === 'register' ? 'Create Your CodeSlay Account' : 'Sign In to CodeSlay'}
            </span>
          </DialogTitle>
          <DialogDescription className="mt-1.5 text-xs" style={{ color: 'var(--cs-text-muted, #5C5E5C)' }}>
            {mode === 'register'
              ? 'Create an account to sync projects to the cloud and unlock Pro or Agency AI generation.'
              : 'Access your synced cloud projects and remaining CodeSlay credits.'}
          </DialogDescription>

          <div
            className="mt-4 grid grid-cols-2 rounded-lg border p-1 text-xs"
            style={{
              backgroundColor: 'var(--cs-bg-canvas, #FAF6F1)',
              borderColor: 'var(--cs-border-subtle, #E5DFD7)',
            }}
          >
            <button
              type="button"
              onClick={() => authModalModeAtom.set('register')}
              className={classNames(
                'rounded-md py-1.5 font-medium transition-colors',
                mode === 'register' ? 'text-white shadow-sm' : 'hover:opacity-90',
              )}
              style={
                mode === 'register'
                  ? { backgroundColor: 'var(--cs-brand-green, #235451)' }
                  : { color: 'var(--cs-text-muted, #5C5E5C)' }
              }
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => authModalModeAtom.set('login')}
              className={classNames(
                'rounded-md py-1.5 font-medium transition-colors',
                mode === 'login' ? 'text-white shadow-sm' : 'hover:opacity-90',
              )}
              style={
                mode === 'login'
                  ? { backgroundColor: 'var(--cs-brand-green, #235451)' }
                  : { color: 'var(--cs-text-muted, #5C5E5C)' }
              }
            >
              Sign In
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            {mode === 'register' && (
              <label className="block text-xs font-medium" style={{ color: 'var(--cs-text-muted, #5C5E5C)' }}>
                Name
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="mt-1 w-full rounded-lg border px-3 py-2 text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--cs-bg-canvas, #FAF6F1)',
                    borderColor: 'var(--cs-border-subtle, #E5DFD7)',
                    color: 'var(--cs-text-primary, #141615)',
                  }}
                />
              </label>
            )}

            <label className="block text-xs font-medium" style={{ color: 'var(--cs-text-muted, #5C5E5C)' }}>
              Email
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm outline-none"
                style={{
                  backgroundColor: 'var(--cs-bg-canvas, #FAF6F1)',
                  borderColor: 'var(--cs-border-subtle, #E5DFD7)',
                  color: 'var(--cs-text-primary, #141615)',
                }}
              />
            </label>

            <label className="block text-xs font-medium" style={{ color: 'var(--cs-text-muted, #5C5E5C)' }}>
              Password
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="mt-1 w-full rounded-lg border px-3 py-2 text-sm outline-none"
                style={{
                  backgroundColor: 'var(--cs-bg-canvas, #FAF6F1)',
                  borderColor: 'var(--cs-border-subtle, #E5DFD7)',
                  color: 'var(--cs-text-primary, #141615)',
                }}
              />
            </label>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-500/30 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="cs-cta-button w-full rounded-lg px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Please wait...' : mode === 'register' ? 'Create Account' : 'Sign In'}
            </button>
          </form>
        </div>
      </Dialog>
    </DialogRoot>
  );
};
