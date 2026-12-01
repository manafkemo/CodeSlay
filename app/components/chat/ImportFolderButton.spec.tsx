import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ImportFolderButton } from './ImportFolderButton';

describe('ImportFolderButton', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  });

  it('opens the custom CodeSlay confirmation modal before picking a folder', () => {
    render(<ImportFolderButton />);

    fireEvent.click(screen.getByRole('button', { name: /import folder/i }));

    expect(screen.getByText('Import Local Project Folder')).toBeInTheDocument();
    expect(screen.getByText(/browser's local WebContainer/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /choose folder/i })).toBeInTheDocument();
  });

  it('scans a folder via showDirectoryPicker, displays summary, and imports files on confirm', async () => {
    const importChat = vi.fn().mockResolvedValue(undefined);
    const appFile = new File(['export const App = () => <div />;'], 'App.tsx', { type: 'text/plain' });

    const rootHandle = {
      kind: 'directory',
      name: 'my-codeslay-app',
      async *values() {
        yield {
          kind: 'directory',
          name: 'node_modules',
          async *values() {},
        };
        yield {
          kind: 'directory',
          name: 'src',
          async *values() {
            yield {
              kind: 'file',
              name: 'App.tsx',
              getFile: async () => appFile,
            };
          },
        };
      },
    };

    window.showDirectoryPicker = vi.fn().mockResolvedValue(rootHandle as unknown as FileSystemDirectoryHandle);

    render(<ImportFolderButton importChat={importChat} />);

    fireEvent.click(screen.getByRole('button', { name: /import folder/i }));
    fireEvent.click(screen.getByRole('button', { name: /choose folder/i }));

    await waitFor(() => {
      expect(screen.getByText('Confirm Folder Import')).toBeInTheDocument();
    });

    expect(screen.getByText('my-codeslay-app')).toBeInTheDocument();
    expect(screen.getByText('src/App.tsx')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Import 1 File' }));

    await waitFor(() => {
      expect(importChat).toHaveBeenCalledOnce();
    });
    expect(importChat.mock.calls[0][0]).toBe('my-codeslay-app');
  });
});
