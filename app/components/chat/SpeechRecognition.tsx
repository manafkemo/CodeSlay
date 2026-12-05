import React from 'react';
import { IconButton } from '~/components/ui/IconButton';
import { formatRecordingTime } from '~/lib/hooks/useWhisperRecorder';
import { classNames } from '~/utils/classNames';

export const SpeechRecognitionButton = ({
  isListening,
  isTranscribing = false,
  onStart,
  onStop,
  disabled,
}: {
  isListening: boolean;
  isTranscribing?: boolean;
  onStart: () => void;
  onStop: () => void;
  disabled: boolean;
}) => {
  return (
    <IconButton
      title={
        isTranscribing
          ? 'Transcribing voice prompt...'
          : isListening
            ? 'Stop recording & transcribe'
            : 'Record voice prompt (Whisper)'
      }
      disabled={disabled || isTranscribing}
      className={classNames('cs-voice-btn transition-all', {
        'text-red-600 bg-red-50 border-red-300': isListening,
      })}
      onClick={isListening ? onStop : onStart}
    >
      {isTranscribing ? (
        <div className="i-svg-spinners:90-ring-with-bg text-xl" />
      ) : isListening ? (
        <div className="i-ph:stop-circle text-xl" />
      ) : (
        <div className="i-ph:microphone text-xl" />
      )}
    </IconButton>
  );
};

export const VoiceRecorderBar = ({
  isRecording,
  isTranscribing,
  durationSeconds,
  levels,
  onStop,
  onCancel,
}: {
  isRecording: boolean;
  isTranscribing: boolean;
  durationSeconds: number;
  levels: number[];
  onStop: () => void;
  onCancel: () => void;
}) => {
  if (!isRecording && !isTranscribing) {
    return null;
  }

  return (
    <div
      className="mx-3 mb-2 flex items-center justify-between gap-3 rounded-lg border px-3 py-1.5 text-xs"
      style={{
        backgroundColor: 'var(--cs-bg-canvas, #FAF6F1)',
        borderColor: 'var(--cs-border-subtle, #E5DFD7)',
        color: 'var(--cs-text-primary, #141615)',
      }}
      role="status"
      aria-live="polite"
    >
      {isRecording ? (
        <>
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse shrink-0" />
            <span className="font-mono font-medium" style={{ color: 'var(--cs-text-primary, #141615)' }}>
              {formatRecordingTime(durationSeconds)}
            </span>
            <div className="flex items-center gap-0.5 h-4" aria-hidden="true">
              {levels.map((level, idx) => (
                <span
                  key={idx}
                  className="w-1 rounded-full transition-all duration-75"
                  style={{
                    height: `${Math.round(level * 16)}px`,
                    backgroundColor: 'var(--cs-brand-green, #235451)',
                  }}
                />
              ))}
            </div>
            <span className="truncate" style={{ color: 'var(--cs-text-muted, #5C5E5C)' }}>
              Listening…
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onCancel}
              className="rounded px-2 py-0.5 text-xs hover:opacity-80"
              style={{ color: 'var(--cs-text-muted, #5C5E5C)' }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onStop}
              className="rounded px-2.5 py-0.5 text-xs font-semibold text-white"
              style={{ backgroundColor: 'var(--cs-brand-green, #235451)' }}
            >
              Done
            </button>
          </div>
        </>
      ) : (
        <div className="flex items-center gap-2" style={{ color: 'var(--cs-text-muted, #5C5E5C)' }}>
          <span
            className="i-svg-spinners:90-ring-with-bg text-sm"
            style={{ color: 'var(--cs-brand-green, #235451)' }}
          />
          <span>Transcribing audio with server-side Whisper…</span>
        </div>
      )}
    </div>
  );
};
