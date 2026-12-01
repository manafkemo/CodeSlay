import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_LOCAL_WHISPER_URL,
  GROQ_TRANSCRIBE_URL,
  GROQ_WHISPER_MODEL,
  WHISPER_DOMAIN_PROMPT,
  formatTranscript,
  transcribeAudio,
} from './transcribe.server';

describe('transcribe.server dual Whisper pipeline', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('normalizes transcript spacing cleanly', () => {
    expect(formatTranscript('  Create   a React\n  component  ')).toBe('Create a React component');
  });

  it('uses Tier 1 Groq Cloud Whisper with whisper-large-v3-turbo and domain prompt when key is set', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ text: '  Build a Tailwind navbar  ' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' });

    const result = await transcribeAudio({
      audioBlob: blob,
      groqApiKey: 'gsk_test_123',
      fetchFn,
    });

    expect(result).toEqual({
      text: 'Build a Tailwind navbar',
      tier: 'groq-cloud',
      model: GROQ_WHISPER_MODEL,
    });
    expect(fetchFn).toHaveBeenCalledOnce();
    expect(fetchFn.mock.calls[0][0]).toBe(GROQ_TRANSCRIBE_URL);

    const init = fetchFn.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer gsk_test_123');

    const sentForm = init.body as FormData;
    expect(sentForm.get('model')).toBe(GROQ_WHISPER_MODEL);
    expect(sentForm.get('prompt')).toBe(WHISPER_DOMAIN_PROMPT);
  });

  it('falls back to Tier 2A local Whisper microservice when no Groq key is configured', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ text: 'Add Supabase auth', model: 'faster-whisper-small' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' });

    const result = await transcribeAudio({
      audioBlob: blob,
      fetchFn,
    });

    expect(result).toEqual({
      text: 'Add Supabase auth',
      tier: 'local-whisper-service',
      model: 'faster-whisper-small',
    });
    expect(fetchFn).toHaveBeenCalledOnce();
    expect(fetchFn.mock.calls[0][0]).toBe(`${DEFAULT_LOCAL_WHISPER_URL}/transcribe`);
  });

  it('falls back from failed Tier 1 Groq request to Tier 2A local Whisper', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ text: 'Fallback worked', model: 'faster-whisper-small' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' });

    const result = await transcribeAudio({
      audioBlob: blob,
      groqApiKey: 'gsk_bad',
      fetchFn,
    });

    expect(result.tier).toBe('local-whisper-service');
    expect(result.text).toBe('Fallback worked');
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('throws a clear setup error when all transcription tiers are unavailable', async () => {
    const fetchFn = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));
    const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' });

    await expect(transcribeAudio({ audioBlob: blob, fetchFn })).rejects.toThrow(/scripts\/setup-whisper\.sh/);
  });
});
