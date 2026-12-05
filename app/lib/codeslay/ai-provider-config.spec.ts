// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  executeWithAiFallback,
  resolveServerAiExecutionTargets,
  resolveServerAiProviderConfig,
} from './ai-provider-config.server';
import { streamText } from '~/lib/.server/llm/stream-text';
import { action as chatAction } from '~/routes/api.chat';
import { loader as checkEnvKeyLoader } from '~/routes/api.check-env-key';
import { action as llmcallAction } from '~/routes/api.llmcall';
import { loader as modelsLoader } from '~/routes/api.models';

vi.mock('~/lib/.server/llm/stream-text', () => ({
  streamText: vi.fn(),
}));

vi.mock('~/lib/codeslay/auth-billing/snapshot-handlers', () => ({
  enforceChatCreditsIfAuthenticated: vi.fn(async () => null),
}));

const ENV_KEYS = [
  'CODESLAY_DEFAULT_PROVIDER',
  'CODESLAY_DEFAULT_MODEL',
  'CODESLAY_FALLBACK_PROVIDER',
  'CODESLAY_FALLBACK_MODEL',
  'ANTHROPIC_API_KEY',
  'OPENAI_API_KEY',
  'GOOGLE_GENERATIVE_AI_API_KEY',
  'GROQ_API_KEY',
  'OPEN_ROUTER_API_KEY',
];

describe('Admin-Managed AI Provider Config & Enforcement', () => {
  const originalEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      originalEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const key of ENV_KEYS) {
      if (originalEnv[key] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[key];
    }
  });

  it('auto-selects first configured non-placeholder key and honors explicit admin overrides', () => {
    process.env.ANTHROPIC_API_KEY = 'your_anthropic_api_key_here';
    process.env.OPENAI_API_KEY = 'sk-real-openai-test-key';
    process.env.GROQ_API_KEY = 'gsk_real_groq_test_key';

    const autoConfig = resolveServerAiProviderConfig();
    expect(autoConfig.primary).toEqual({ provider: 'OpenAI', model: 'gpt-4o' });
    expect(autoConfig.configuredProviders).toEqual(['OpenAI', 'Groq']);
    expect(autoConfig.fallback).toBeNull();

    const explicitConfig = resolveServerAiProviderConfig({
      CODESLAY_DEFAULT_PROVIDER: 'anthropic',
      CODESLAY_DEFAULT_MODEL: 'claude-sonnet-4-6',
      CODESLAY_FALLBACK_PROVIDER: 'groq',
      CODESLAY_FALLBACK_MODEL: 'llama-3.3-70b-versatile',
    });

    expect(explicitConfig.primary).toEqual({ provider: 'Anthropic', model: 'claude-sonnet-4-6' });
    expect(explicitConfig.fallback).toEqual({ provider: 'Groq', model: 'llama-3.3-70b-versatile' });
    expect(resolveServerAiExecutionTargets({ CODESLAY_DEFAULT_PROVIDER: 'groq' })).toEqual([
      { provider: 'Groq', model: 'llama-3.3-70b-versatile' },
    ]);
  });

  it('scopes /api/models and /api/check-env-key strictly to server config and ignores cookies', async () => {
    process.env.CODESLAY_DEFAULT_PROVIDER = 'Anthropic';
    process.env.CODESLAY_DEFAULT_MODEL = 'claude-sonnet-4-6';
    process.env.ANTHROPIC_API_KEY = 'sk-ant-server-only';

    const cookieHeader = `apiKeys=${encodeURIComponent(JSON.stringify({ OpenAI: 'sk-client-spoof' }))}`;
    const modelsRes = await modelsLoader({
      request: new Request('http://localhost/api/models?providers=OpenAI,Google', { headers: { Cookie: cookieHeader } }),
      params: {},
      context: { cloudflare: { env: {} } },
    });
    const modelsJson = (await modelsRes.json()) as { defaultProvider: { name: string }; providers: Array<{ name: string }>; modelList: Array<{ name: string; provider: string }> };

    expect(modelsJson.defaultProvider.name).toBe('Anthropic');
    expect(modelsJson.providers.map((p) => p.name)).toEqual(['Anthropic']);
    expect(modelsJson.modelList).toHaveLength(1);
    expect(modelsJson.modelList[0]).toMatchObject({ name: 'claude-sonnet-4-6', provider: 'Anthropic' });

    const spoofKeyRes = (await checkEnvKeyLoader({
      request: new Request('http://localhost/api/check-env-key?provider=OpenAI', { headers: { Cookie: cookieHeader } }),
      params: {},
      context: { clientAddress: '127.0.0.1', cloudflare: { env: {} } },
    } as any)) as Response;
    expect(await spoofKeyRes.json()).toEqual({ isSet: false });
  });

  it('strips client apiKeys and provider/model overrides in /api/llmcall and supports fallback', async () => {
    process.env.CODESLAY_DEFAULT_PROVIDER = 'Anthropic';
    process.env.CODESLAY_DEFAULT_MODEL = 'claude-sonnet-4-6';
    process.env.CODESLAY_FALLBACK_PROVIDER = 'OpenAI';
    process.env.CODESLAY_FALLBACK_MODEL = 'gpt-4o';

    const streamMock = vi.mocked(streamText);
    streamMock.mockRejectedValueOnce(new Error('Primary failed')).mockResolvedValueOnce({
      textStream: new ReadableStream({ start: (c) => { c.enqueue('patched'); c.close(); } }),
    } as any);

    const res = await llmcallAction({
      request: new Request('http://localhost/api/llmcall', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: `apiKeys=${encodeURIComponent(JSON.stringify({ OpenAI: 'sk-client-bypass' }))}` },
        body: JSON.stringify({ system: 'Patch diff', message: 'Apply micro diff', model: 'claude-opus-4-8', provider: { name: 'OpenAI' }, streamOutput: true }),
      }),
      params: {},
      context: { clientAddress: '127.0.0.1', cloudflare: { env: {} } },
    } as any);

    expect(res.status).toBe(200);
    expect(await res.text()).toBe('patched');
    expect(streamMock).toHaveBeenCalledTimes(2);
    expect(streamMock.mock.calls[0][0]).toMatchObject({ provider: 'Anthropic', model: 'claude-sonnet-4-6', apiKeys: {}, providerSettings: {} });
    expect(streamMock.mock.calls[1][0]).toMatchObject({ provider: 'OpenAI', model: 'gpt-4o', apiKeys: {}, providerSettings: {} });
  });

  it('executeWithAiFallback rethrows when no fallback is configured', async () => {
    const config = resolveServerAiProviderConfig({ CODESLAY_DEFAULT_PROVIDER: 'Groq' });
    await expect(
      executeWithAiFallback(config, async () => {
        throw new Error('Upstream unavailable');
      }),
    ).rejects.toThrow('Upstream unavailable');
  });

  it('enforces server provider/model and strips client apiKeys cookies in /api/chat', async () => {
    process.env.CODESLAY_DEFAULT_PROVIDER = 'Anthropic';
    process.env.CODESLAY_DEFAULT_MODEL = 'claude-sonnet-4-6';

    const streamMock = vi.mocked(streamText);
    streamMock.mockResolvedValueOnce({
      stream: new ReadableStream({ start: (c) => c.close() }),
    } as any);

    const res = await chatAction({
      request: new Request('http://localhost/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: `apiKeys=${encodeURIComponent(JSON.stringify({ OpenAI: 'sk-client-override' }))}`,
        },
        body: JSON.stringify({
          messages: [{ id: 'm1', role: 'user', content: '[Model: gpt-5.5-pro]\n\n[Provider: OpenAI]\n\nHello' }],
          chatMode: 'discuss',
        }),
      }),
      params: {},
      context: { clientAddress: '127.0.0.1', cloudflare: { env: {} } },
    } as any);

    expect(res.status).toBe(200);
    await res.text();
    expect(streamMock).toHaveBeenCalledTimes(1);
    expect(streamMock.mock.calls[0][0]).toMatchObject({
      provider: 'Anthropic',
      model: 'claude-sonnet-4-6',
      apiKeys: {},
      providerSettings: {},
    });
  });
});
