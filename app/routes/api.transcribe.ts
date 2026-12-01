import type { ActionFunctionArgs } from 'react-router';
import { ApiError, toApiErrorResponse } from '~/lib/.server/api/errors';
import {
  DEFAULT_LOCAL_WHISPER_URL,
  DEFAULT_WHISPER_CACHE_DIR,
  WHISPER_DOMAIN_PROMPT,
  transcribeAudio,
} from '~/lib/.server/audio/transcribe.server';
import { getApiKeysFromCookie } from '~/lib/api/cookies';
import { withSecurity } from '~/lib/security';
import { createScopedLogger } from '~/utils/logger';

const logger = createScopedLogger('api.transcribe');
const MAX_AUDIO_BYTES = 25 * 1024 * 1024; // 25 MB Whisper upload limit

export const action = withSecurity(transcribeAction, {
  allowedMethods: ['POST'],
});

async function transcribeAction({ context, request }: ActionFunctionArgs) {
  try {
    const contentType = request.headers.get('content-type') || '';

    if (!contentType.includes('multipart/form-data')) {
      return Response.json(
        { error: true, message: 'Expected multipart/form-data with an audio file field.' },
        { status: 400 },
      );
    }

    const formData = await request.formData();
    const audioEntry = formData.get('audio') ?? formData.get('file');

    if (!(audioEntry instanceof Blob) || audioEntry.size === 0) {
      return Response.json({ error: true, message: 'Missing or empty audio blob in request.' }, { status: 400 });
    }

    if (audioEntry.size > MAX_AUDIO_BYTES) {
      return Response.json(
        { error: true, message: 'Audio recording exceeds the 25 MB upload limit.' },
        { status: 413 },
      );
    }

    const cookieHeader = request.headers.get('Cookie');
    const apiKeys = getApiKeysFromCookie(cookieHeader);

    const cloudflareEnv = (context as unknown as { cloudflare?: { env?: Record<string, string | undefined> } })
      ?.cloudflare?.env;

    const groqApiKey = apiKeys.Groq || apiKeys.GROQ_API_KEY || cloudflareEnv?.GROQ_API_KEY || process.env.GROQ_API_KEY;

    const localWhisperUrl =
      cloudflareEnv?.WHISPER_SERVER_URL || process.env.WHISPER_SERVER_URL || DEFAULT_LOCAL_WHISPER_URL;

    const cacheDir = cloudflareEnv?.WHISPER_CACHE_DIR || process.env.WHISPER_CACHE_DIR || DEFAULT_WHISPER_CACHE_DIR;

    const customPrompt = formData.get('prompt');
    const language = formData.get('language');
    const filename = audioEntry instanceof File && audioEntry.name ? audioEntry.name : 'recording.webm';

    const result = await transcribeAudio({
      audioBlob: audioEntry,
      filename,
      prompt: typeof customPrompt === 'string' && customPrompt.trim() ? customPrompt : WHISPER_DOMAIN_PROMPT,
      language: typeof language === 'string' && language.trim() ? language.trim() : undefined,
      groqApiKey,
      localWhisperUrl,
      cacheDir,
    });

    return Response.json(result);
  } catch (error) {
    logger.error('Audio transcription failed:', error);

    const apiError =
      error instanceof ApiError
        ? error
        : new ApiError(error instanceof Error ? error.message : 'Transcription failed', {
            status: 503,
            code: 'transcription_unavailable',
            provider: 'whisper',
            cause: error,
          });

    return toApiErrorResponse(apiError, 'whisper');
  }
}
