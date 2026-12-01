import { afterEach, describe, expect, it, vi } from 'vitest';
import { LLMManager } from '~/lib/modules/llm/manager';
import LMStudioProvider from '~/lib/modules/llm/providers/lmstudio';
import OllamaProvider from '~/lib/modules/llm/providers/ollama';

describe('CodeSlay performance optimizations', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('skips local Ollama and LMStudio network pings when disabled or unconfigured', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const ollama = new OllamaProvider();
    const lmstudio = new LMStudioProvider();

    await expect(ollama.getDynamicModels(undefined, { enabled: false }, {})).resolves.toEqual([]);
    await expect(lmstudio.getDynamicModels(undefined, { enabled: false }, {})).resolves.toEqual([]);

    const manager = LLMManager.getInstance({});
    await manager.updateModelList({
      enabledProviderNames: ['Ollama', 'LMStudio'],
    });
    await manager.getModelListFromProvider(ollama, {});
    await manager.getModelListFromProvider(lmstudio, {});

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('defers WebContainer boot until explicitly awaited', async () => {
    const wcModule = await import('~/lib/webcontainer');
    const lazy = wcModule.webcontainer as Promise<unknown> & { __isBooted?: () => boolean };

    /*
     * Under SSR vitest node environment, webcontainer is a pending noop promise;
     * verify importing ~/lib/webcontainer does not throw or trigger eager WebContainer.boot
     */
    expect(lazy).toBeDefined();
    expect(wcModule.webcontainerContext.loaded).toBe(false);
  });
});
