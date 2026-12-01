import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';

export interface UseWhisperRecorderOptions {
  onTranscription?: (text: string, meta?: { tier: string; model: string }) => void;
  endpoint?: string;
  language?: string;
  prompt?: string;
  maxDurationSeconds?: number;
}

export interface UseWhisperRecorderReturn {
  isRecording: boolean;
  isTranscribing: boolean;
  durationSeconds: number;
  levels: number[];
  error: string | null;
  startRecording: () => Promise<void>;
  stopRecording: () => void;
  cancelRecording: () => void;
}

const DEFAULT_LEVELS = [0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2];
const MAX_DEFAULT_DURATION_SECONDS = 120;

function selectAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }

  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];

  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

export function formatRecordingTime(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);

  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function useWhisperRecorder(options: UseWhisperRecorderOptions = {}): UseWhisperRecorderReturn {
  const {
    onTranscription,
    endpoint = '/api/transcribe',
    language,
    prompt,
    maxDurationSeconds = MAX_DEFAULT_DURATION_SECONDS,
  } = options;

  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [levels, setLevels] = useState<number[]>(DEFAULT_LEVELS);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const cancelledRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const onTranscriptionRef = useRef(onTranscription);
  onTranscriptionRef.current = onTranscription;

  const cleanupMedia = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }

      streamRef.current = null;
    }

    if (audioContextRef.current) {
      void audioContextRef.current.close().catch(() => undefined);
      audioContextRef.current = null;
    }

    setLevels(DEFAULT_LEVELS);
  }, []);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;

      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore stop errors during unmount
        }
      }

      cleanupMedia();
    };
  }, [cleanupMedia]);

  const uploadAndTranscribe = useCallback(
    async (audioBlob: Blob) => {
      if (audioBlob.size === 0) {
        return;
      }

      setIsTranscribing(true);
      setError(null);

      try {
        const formData = new FormData();
        const ext = audioBlob.type.includes('mp4') ? 'm4a' : audioBlob.type.includes('ogg') ? 'ogg' : 'webm';
        formData.append('audio', audioBlob, `voice-prompt.${ext}`);

        if (prompt) {
          formData.append('prompt', prompt);
        }

        if (language) {
          formData.append('language', language);
        }

        const response = await fetch(endpoint, {
          method: 'POST',
          body: formData,
        });

        const payload = (await response.json()) as {
          text?: string;
          tier?: string;
          model?: string;
          message?: string;
          error?: boolean;
        };

        if (!response.ok || payload.error) {
          throw new Error(payload.message || `Transcription failed (${response.status})`);
        }

        const transcriptText = (payload.text || '').trim();

        if (!transcriptText) {
          toast.info('No speech detected in recording.');
          return;
        }

        onTranscriptionRef.current?.(transcriptText, {
          tier: payload.tier || 'server',
          model: payload.model || 'whisper',
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to transcribe audio.';
        setError(message);
        toast.error(message);
      } finally {
        setIsTranscribing(false);
      }
    },
    [endpoint, language, prompt],
  );

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;

    if (!recorder || recorder.state === 'inactive') {
      setIsRecording(false);
      cleanupMedia();

      return;
    }

    cancelledRef.current = false;
    setIsRecording(false);
    recorder.stop();
  }, [cleanupMedia]);

  const cancelRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    cancelledRef.current = true;
    chunksRef.current = [];
    setIsRecording(false);
    setDurationSeconds(0);

    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      cleanupMedia();
    }
  }, [cleanupMedia]);

  const startRecording = useCallback(async () => {
    if (isRecording || isTranscribing) {
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      const msg = 'Audio recording is not supported in this browser.';
      setError(msg);
      toast.error(msg);

      return;
    }

    setError(null);
    cancelledRef.current = false;
    chunksRef.current = [];
    setDurationSeconds(0);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const mimeType = selectAudioMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const wasCancelled = cancelledRef.current;
        const recordedMimeType = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: recordedMimeType });
        chunksRef.current = [];
        mediaRecorderRef.current = null;
        cleanupMedia();
        setDurationSeconds(0);

        if (!wasCancelled) {
          void uploadAndTranscribe(blob);
        }
      };

      // Sample microphone levels via Web Audio AnalyserNode for crisp waveform UI
      if (typeof window !== 'undefined' && typeof window.AudioContext === 'function') {
        try {
          const audioCtx = new window.AudioContext();
          audioContextRef.current = audioCtx;

          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 32;
          source.connect(analyser);

          const dataArray = new Uint8Array(analyser.frequencyBinCount);

          const sampleLevels = () => {
            if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== 'recording') {
              return;
            }

            analyser.getByteFrequencyData(dataArray);

            const bars = Array.from({ length: 8 }, (_, idx) => {
              const value = dataArray[idx % dataArray.length] ?? 0;
              return Math.max(0.18, Math.min(1, value / 180));
            });
            setLevels(bars);
            rafRef.current = requestAnimationFrame(sampleLevels);
          };

          rafRef.current = requestAnimationFrame(sampleLevels);
        } catch {
          // Waveform falls back to default bars if AudioContext is unavailable
        }
      }

      const startedAt = Date.now();
      timerRef.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - startedAt) / 1000);
        setDurationSeconds(elapsed);

        if (elapsed >= maxDurationSeconds) {
          stopRecording();
        }
      }, 250);

      recorder.start(250);
      setIsRecording(true);
    } catch (err) {
      cleanupMedia();

      const message =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Microphone access denied. Allow microphone permissions to record voice prompts.'
          : err instanceof Error
            ? err.message
            : 'Unable to access microphone.';
      setError(message);
      toast.error(message);
    }
  }, [cleanupMedia, isRecording, isTranscribing, maxDurationSeconds, stopRecording, uploadAndTranscribe]);

  return {
    isRecording,
    isTranscribing,
    durationSeconds,
    levels,
    error,
    startRecording,
    stopRecording,
    cancelRecording,
  };
}
