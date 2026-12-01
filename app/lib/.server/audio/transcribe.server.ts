import { createScopedLogger } from '~/utils/logger';

const logger = createScopedLogger('transcribe.server');

export const WHISPER_DOMAIN_PROMPT =
  'Software engineering, React, TypeScript, Tailwind CSS, Supabase, APIs, Arabic and English mixed commands';

export const GROQ_TRANSCRIBE_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';
export const GROQ_WHISPER_MODEL = 'whisper-large-v3-turbo';
export const DEFAULT_LOCAL_WHISPER_URL = 'http://127.0.0.1:8765';
export const LOCAL_ONNX_WHISPER_MODEL = 'Xenova/whisper-small';
export const DEFAULT_WHISPER_CACHE_DIR = './.cache/whisper';

export interface TranscribeOptions {
  audioBlob: Blob;
  filename?: string;
  prompt?: string;
  language?: string;
  groqApiKey?: string;
  localWhisperUrl?: string;
  cacheDir?: string;
  fetchFn?: typeof fetch;
}

export interface TranscribeResult {
  text: string;
  tier: 'groq-cloud' | 'local-whisper-service' | 'local-onnx-whisper';
  model: string;
}

let cachedOnnxPipelinePromise: Promise<
  (audio: Float32Array, options?: Record<string, unknown>) => Promise<{ text?: string }>
> | null = null;

export function formatTranscript(rawText: string): string {
  return rawText.replace(/\s+/g, ' ').trim();
}

function isRealNodeRuntime(): boolean {
  return typeof process !== 'undefined' && Boolean(process.versions?.node) && process.env.CLOUDFLARE_WORKER !== 'true';
}

export async function transcribeWithGroq(options: {
  audioBlob: Blob;
  filename: string;
  prompt: string;
  language?: string;
  apiKey: string;
  fetchFn: typeof fetch;
}): Promise<TranscribeResult> {
  const formData = new FormData();
  formData.append('file', options.audioBlob, options.filename);
  formData.append('model', GROQ_WHISPER_MODEL);
  formData.append('prompt', options.prompt);
  formData.append('response_format', 'json');
  formData.append('temperature', '0');

  if (options.language) {
    formData.append('language', options.language);
  }

  const response = await options.fetchFn(GROQ_TRANSCRIBE_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${options.apiKey}`,
    },
    body: formData,
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => '');
    throw new Error(`Groq Whisper error (${response.status}): ${errorBody.slice(0, 200) || response.statusText}`);
  }

  const data = (await response.json()) as { text?: string };

  return {
    text: formatTranscript(data.text || ''),
    tier: 'groq-cloud',
    model: GROQ_WHISPER_MODEL,
  };
}

export async function transcribeWithLocalMicroservice(options: {
  audioBlob: Blob;
  filename: string;
  prompt: string;
  language?: string;
  baseUrl: string;
  fetchFn: typeof fetch;
}): Promise<TranscribeResult> {
  const endpoint = `${options.baseUrl.replace(/\/+$/, '')}/transcribe`;
  const formData = new FormData();
  formData.append('file', options.audioBlob, options.filename);
  formData.append('prompt', options.prompt);

  if (options.language) {
    formData.append('language', options.language);
  }

  const response = await options.fetchFn(endpoint, {
    method: 'POST',
    body: formData,
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    const errorBody = await response.text().catch(() => '');
    throw new Error(
      `Local Whisper service error (${response.status}): ${errorBody.slice(0, 200) || response.statusText}`,
    );
  }

  const data = (await response.json()) as { text?: string; model?: string };

  return {
    text: formatTranscript(data.text || ''),
    tier: 'local-whisper-service',
    model: data.model || 'faster-whisper-small',
  };
}

async function decodeAudioToFloat32Pcm(audioBlob: Blob): Promise<Float32Array> {
  const { spawn } = await import('node:child_process');
  const inputBuffer = Buffer.from(await audioBlob.arrayBuffer());

  return new Promise<Float32Array>((resolve, reject) => {
    const ffmpeg = spawn('ffmpeg', [
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      'pipe:0',
      '-f',
      'f32le',
      '-ac',
      '1',
      '-ar',
      '16000',
      'pipe:1',
    ]) as unknown as {
      stdout: { on(event: string, listener: (chunk: Buffer) => void): void };
      stderr: { on(event: string, listener: (chunk: Buffer) => void): void };
      stdin: { write(buf: Buffer): void; end(): void };
      on(event: 'error', listener: (error: Error) => void): void;
      on(event: 'close', listener: (code: number | null) => void): void;
    };

    const chunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];

    ffmpeg.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    ffmpeg.stderr.on('data', (chunk: Buffer) => stderrChunks.push(chunk));
    ffmpeg.on('error', (error: Error) => {
      reject(new Error(`ffmpeg unavailable for audio decoding: ${error.message}`));
    });
    ffmpeg.on('close', (code: number | null) => {
      if (code !== 0) {
        const stderr = Buffer.concat(stderrChunks).toString('utf8').trim();
        reject(new Error(`ffmpeg exited with code ${code}: ${stderr || 'failed to decode audio'}`));

        return;
      }

      const pcmBuffer = Buffer.concat(chunks);

      const floatArray = new Float32Array(
        pcmBuffer.buffer,
        pcmBuffer.byteOffset,
        Math.floor(pcmBuffer.byteLength / Float32Array.BYTES_PER_ELEMENT),
      );
      resolve(floatArray);
    });

    ffmpeg.stdin.write(inputBuffer);
    ffmpeg.stdin.end();
  });
}

async function getOnnxWhisperPipeline(cacheDir: string) {
  if (!cachedOnnxPipelinePromise) {
    cachedOnnxPipelinePromise = (async () => {
      const moduleName = '@huggingface/transformers';

      const transformers = (await import(/* @vite-ignore */ moduleName)) as {
        env: { cacheDir: string; allowLocalModels?: boolean };
        pipeline: (
          task: string,
          model: string,
          opts?: Record<string, unknown>,
        ) => Promise<(audio: Float32Array, options?: Record<string, unknown>) => Promise<{ text?: string }>>;
      };

      transformers.env.cacheDir = cacheDir;

      return transformers.pipeline('automatic-speech-recognition', LOCAL_ONNX_WHISPER_MODEL, {
        dtype: 'q8',
      });
    })().catch((error) => {
      cachedOnnxPipelinePromise = null;
      throw error;
    });
  }

  return cachedOnnxPipelinePromise;
}

export async function transcribeWithOnnxNode(options: {
  audioBlob: Blob;
  prompt: string;
  language?: string;
  cacheDir: string;
}): Promise<TranscribeResult> {
  if (!isRealNodeRuntime()) {
    throw new Error('In-process ONNX Whisper requires a Node.js runtime.');
  }

  const [pcmAudio, transcriber] = await Promise.all([
    decodeAudioToFloat32Pcm(options.audioBlob),
    getOnnxWhisperPipeline(options.cacheDir),
  ]);

  const output = await transcriber(pcmAudio, {
    chunk_length_s: 30,
    stride_length_s: 5,
    initial_prompt: options.prompt,
    ...(options.language ? { language: options.language } : {}),
  });

  return {
    text: formatTranscript(output.text || ''),
    tier: 'local-onnx-whisper',
    model: LOCAL_ONNX_WHISPER_MODEL,
  };
}

export async function transcribeAudio(options: TranscribeOptions): Promise<TranscribeResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const filename = options.filename || 'recording.webm';
  const prompt = options.prompt?.trim() || WHISPER_DOMAIN_PROMPT;
  const localWhisperUrl = options.localWhisperUrl || DEFAULT_LOCAL_WHISPER_URL;
  const cacheDir = options.cacheDir || DEFAULT_WHISPER_CACHE_DIR;
  const errors: string[] = [];

  // Tier 1: Groq Cloud Whisper (if user or server Groq API key is configured)
  if (options.groqApiKey?.trim()) {
    try {
      return await transcribeWithGroq({
        audioBlob: options.audioBlob,
        filename,
        prompt,
        language: options.language,
        apiKey: options.groqApiKey.trim(),
        fetchFn,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn('Tier 1 Groq Whisper failed; falling back to local Whisper:', message);
      errors.push(message);
    }
  }

  // Tier 2A: Self-hosted local faster-whisper microservice (127.0.0.1:8765)
  try {
    return await transcribeWithLocalMicroservice({
      audioBlob: options.audioBlob,
      filename,
      prompt,
      language: options.language,
      baseUrl: localWhisperUrl,
      fetchFn,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.debug('Tier 2A local Whisper microservice unavailable:', message);
    errors.push(message);
  }

  // Tier 2B: In-process Node.js @huggingface/transformers (Xenova/whisper-small cached in ./.cache/whisper)
  try {
    return await transcribeWithOnnxNode({
      audioBlob: options.audioBlob,
      prompt,
      language: options.language,
      cacheDir,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn('Tier 2B local ONNX Whisper unavailable:', message);
    errors.push(message);
  }

  throw new Error(
    `No transcription backend is available. Configure GROQ_API_KEY in Settings/env or start the local Whisper server with "bash scripts/setup-whisper.sh". Details: ${errors.join(' | ')}`,
  );
}
