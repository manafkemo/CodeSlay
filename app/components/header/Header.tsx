import { useStore } from '@nanostores/react';
import { lazy, Suspense } from 'react';
import { ClientOnly } from 'remix-utils/client-only';
import { AgencyButton } from '~/components/codeslay/agency/AgencyButton';
import { AgencyPortalModal } from '~/components/codeslay/agency/AgencyPortalModal';
import { HeaderAuthPill } from '~/components/codeslay/auth/HeaderAuthPill';
import { CodeSlayLogo } from '~/components/codeslay/theme/CodeSlayLogo';
import { ChatDescription } from '~/lib/persistence/ChatDescription.client';
import { chatStore } from '~/lib/stores/chat';
import { classNames } from '~/utils/classNames';

const HeaderActionButtons = lazy(() =>
  import('./HeaderActionButtons.client').then((module) => ({ default: module.HeaderActionButtons })),
);

export function Header() {
  const chat = useStore(chatStore);

  return (
    <header
      className="flex items-center px-4 border-b h-[var(--header-height)]"
      style={{
        backgroundColor: 'var(--cs-bg-canvas, #FAF6F1)',
        borderBottomColor: 'var(--cs-border-subtle, #E5DFD7)',
        color: 'var(--cs-text-primary, #141615)',
      }}
    >
      <div className="flex items-center gap-2 z-logo">
        <button
          type="button"
          data-sidebar-toggle="true"
          onClick={() => document.dispatchEvent(new CustomEvent('toggle-sidebar'))}
          aria-label="Open sidebar"
          title="Open sidebar"
          className="flex items-center justify-center p-1.5 rounded-lg hover:bg-[#F2ECE4] transition-colors cursor-pointer"
          style={{ color: 'var(--cs-brand-green, #235451)' }}
        >
          <span className="inline-block i-ph:sidebar-simple-duotone text-xl" />
        </button>
        <a href="/" className="flex items-center cursor-pointer" aria-label="CodeSlay Home">
          <CodeSlayLogo height={28} />
        </a>
      </div>
      {chat.started && ( // Display ChatDescription and HeaderActionButtons only when the chat has started.
        <>
          <span className="flex-1 px-4 truncate text-center text-bolt-elements-textPrimary">
            <ClientOnly>{() => <ChatDescription />}</ClientOnly>
          </span>
          <ClientOnly>
            {() => (
              <div className="mr-2">
                <Suspense fallback={null}>
                  <HeaderActionButtons chatStarted={chat.started} />
                </Suspense>
              </div>
            )}
          </ClientOnly>
        </>
      )}
      <div className={classNames('flex items-center', { 'ml-auto': !chat.started })}>
        <ClientOnly>
          {() => (
            <>
              <AgencyButton />
              <HeaderAuthPill />
              <AgencyPortalModal />
            </>
          )}
        </ClientOnly>
      </div>
    </header>
  );
}
