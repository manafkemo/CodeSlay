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
      className={classNames('transition-all', {
        'text-red-500 bg-red-500/10': isListening,
        'text-bolt-elements-item-contentAccent': isTranscribing,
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
      className="mx-3 mb-2 flex items-center justify-between gap-3 rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 px-3 py-1.5 text-xs"
      role="status"
      aria-live="polite"
    >
      {isRecording ? (
        <>
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse shrink-0" />
            <span className="font-mono font-medium text-bolt-elements-textPrimary">
              {formatRecordingTime(durationSeconds)}
            </span>
            <div className="flex items-center gap-0.5 h-4" aria-hidden="true">
              {levels.map((level, idx) => (
                <span
                  key={idx}
                  className="w-1 rounded-full bg-accent-500 transition-all duration-75"
                  style={{ height: `${Math.round(level * 16)}px` }}
                />
              ))}
            </div>
            <span className="text-bolt-elements-textTertiary truncate">Listening…</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onCancel}
              className="rounded px-2 py-0.5 text-xs text-bolt-elements-textSecondary hover:bg-bolt-elements-background-depth-3 hover:text-bolt-elements-textPrimary"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onStop}
              className="rounded bg-bolt-elements-button-primary-background px-2.5 py-0.5 text-xs font-semibold text-bolt-elements-button-primary-text hover:bg-bolt-elements-button-primary-backgroundHover"
            >
              Done
            </button>
          </div>
        </>
      ) : (
        <div className="flex items-center gap-2 text-bolt-elements-textSecondary">
          <span className="i-svg-spinners:90-ring-with-bg text-sm text-bolt-elements-item-contentAccent" />
          <span>Transcribing audio with server-side Whisper…</span>
        </div>
      )}
    </div>
  );
};
