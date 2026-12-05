// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ControlPanel } from '~/components/@settings/core/ControlPanel';
import { ChatBox } from '~/components/chat/ChatBox';
import { tabConfigurationStore } from '~/lib/stores/settings';

vi.mock('remix-utils/client-only', () => ({
  ClientOnly: ({ children }: { children: () => React.ReactNode }) => <>{children()}</>,
}));

describe('Phase 2 Admin-Managed AI UI Cleanup', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('hides provider selector, model dropdown, and API key inputs from ChatBox while keeping prompt controls', () => {
    const { container } = render(
      <ChatBox
        isModelSettingsCollapsed={false}
        setIsModelSettingsCollapsed={vi.fn()}
        provider={{ name: 'Anthropic', staticModels: [] }}
        providerList={[{ name: 'Anthropic' }, { name: 'OpenAI' }]}
        modelList={[{ name: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6', provider: 'Anthropic' }]}
        model="claude-sonnet-4-6"
        apiKeys={{}}
        isModelLoading={undefined}
        onApiKeysChange={vi.fn()}
        uploadedFiles={[]}
        imageDataList={[]}
        textareaRef={createRef<HTMLTextAreaElement>()}
        input="Build a coffee shop landing page"
        handleInputChange={vi.fn()}
        handlePaste={vi.fn()}
        TEXTAREA_MIN_HEIGHT={76}
        TEXTAREA_MAX_HEIGHT={200}
        isStreaming={false}
        handleSendMessage={vi.fn()}
        isListening={false}
        startListening={vi.fn()}
        stopListening={vi.fn()}
        chatStarted={false}
        qrModalOpen={false}
        setQrModalOpen={vi.fn()}
        handleFileUpload={vi.fn()}
      />,
    );

    expect(container.querySelector('.cs-prompt-card')).toBeTruthy();
    expect(container.querySelector('.cs-cta-button')).toBeTruthy();
    expect(screen.getByPlaceholderText('How can CodeSlay help you today?')).toBeTruthy();
    expect(screen.queryByTitle('Model Settings')).toBeNull();
    expect(screen.queryByText('Model Settings')).toBeNull();
    expect(screen.queryByText(/API Key/i)).toBeNull();
    expect(screen.queryByText('Claude Sonnet 4.6')).toBeNull();
  });

  it('removes Cloud Providers, Local Providers, and AI Providers from ControlPanel even if cached', () => {
    const prev = tabConfigurationStore.get();
    tabConfigurationStore.set({
      ...prev,
      userTabs: [
        ...prev.userTabs,
        { id: 'cloud-providers', visible: true, window: 'user', order: 3 },
        { id: 'local-providers', visible: true, window: 'user', order: 4 },
      ],
    });

    render(<ControlPanel open={true} onClose={vi.fn()} />);

    expect(screen.getByText('Control Panel')).toBeTruthy();
    expect(screen.queryByText('AI Providers')).toBeNull();
    expect(screen.queryByText('Cloud Providers')).toBeNull();
    expect(screen.queryByText('Local Providers')).toBeNull();
  });
});
