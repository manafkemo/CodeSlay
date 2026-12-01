import { useEffect, useRef, useState } from 'react';
import type { ElementInfo } from './Inspector';
import {
  TAILWIND_BG_COLORS,
  TAILWIND_FONT_SIZE_OPTIONS,
  TAILWIND_MARGIN_OPTIONS,
  TAILWIND_PADDING_OPTIONS,
  TAILWIND_RADIUS_OPTIONS,
  TAILWIND_TEXT_COLORS,
  extractTailwindClass,
  type TailwindControlCategory,
} from '~/lib/codeslay/tailwind-controls';
import { MAX_PENDING_VISUAL_EDITS } from '~/lib/codeslay/visual-edits';
import { classNames } from '~/utils/classNames';

const toColorInputValue = (value: string) => {
  if (/^#[\da-f]{6}$/i.test(value)) {
    return value;
  }

  const shortHex = /^#([\da-f]{3})$/i.exec(value);

  if (shortHex) {
    return `#${shortHex[1]
      .split('')
      .map((digit) => digit + digit)
      .join('')}`;
  }

  const bracketHex = /\[(#[\da-f]{3,6})\]/i.exec(value);

  if (bracketHex) {
    return toColorInputValue(bracketHex[1]);
  }

  const rgbMatch = /^rgba?\(([^)]+)\)/i.exec(value);

  if (!rgbMatch) {
    return '#000000';
  }

  const channels = rgbMatch[1]
    .split(/[,/\s]+/)
    .filter(Boolean)
    .slice(0, 3);

  if (channels.length !== 3) {
    return '#000000';
  }

  return `#${channels
    .map((channel) => {
      const parsed = channel.endsWith('%') ? (Number.parseFloat(channel) * 255) / 100 : Number.parseFloat(channel);
      return Math.max(0, Math.min(255, Math.round(parsed)))
        .toString(16)
        .padStart(2, '0');
    })
    .join('')}`;
};

interface InspectorPanelProps {
  selectedElement: ElementInfo | null;
  pendingCount: number;
  onTailwindChange: (category: TailwindControlCategory, tailwindClass: string) => void;
  onTextChange: (value: string) => void;
  onSrcChange: (src: string) => void;
  onResetElement: () => void;
  onClose: () => void;
}

export const InspectorPanel = ({
  selectedElement,
  pendingCount,
  onTailwindChange,
  onTextChange,
  onSrcChange,
  onResetElement,
  onClose,
}: InspectorPanelProps) => {
  const [textValue, setTextValue] = useState('');
  const [srcValue, setSrcValue] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTextValue(selectedElement?.innerText ?? selectedElement?.textContent ?? '');
    setSrcValue(selectedElement?.src ?? '');
  }, [
    selectedElement?.oid,
    selectedElement?.displayText,
    selectedElement?.innerText,
    selectedElement?.textContent,
    selectedElement?.src,
  ]);

  if (!selectedElement) {
    return null;
  }

  const isImage = selectedElement.tagName === 'IMG';
  const currentClassName = selectedElement.className || '';

  const activeTextColor = extractTailwindClass(currentClassName, 'textColor');
  const activeBgColor = extractTailwindClass(currentClassName, 'bgColor');
  const activePadding = extractTailwindClass(currentClassName, 'padding');
  const activeMargin = extractTailwindClass(currentClassName, 'margin');
  const activeFontSize = extractTailwindClass(currentClassName, 'fontSize');
  const activeBorderRadius = extractTailwindClass(currentClassName, 'borderRadius');

  const shortOid = selectedElement.oid ? selectedElement.oid.split('/').slice(-2).join('/') : '';

  const handleImageUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSrcValue(reader.result);
        onSrcChange(reader.result);
      }
    };
    reader.readAsDataURL(file);
    event.target.value = '';
  };

  return (
    <aside className="absolute right-3 top-14 z-30 flex max-h-[calc(100%-6.5rem)] w-80 flex-col overflow-hidden rounded-xl border border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 shadow-2xl">
      <header className="flex items-start justify-between gap-2 border-b border-bolt-elements-borderColor px-3 py-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-accent-500" />
            <h3 className="text-xs font-semibold uppercase tracking-wide text-bolt-elements-textPrimary">
              Visual Inspector
            </h3>
          </div>
          <p className="mt-0.5 truncate font-mono text-[11px] text-bolt-elements-textSecondary">
            &lt;{selectedElement.tagName.toLowerCase()}&gt;
            {selectedElement.id ? `#${selectedElement.id}` : ''}
          </p>
          {selectedElement.oid && (
            <p className="truncate font-mono text-[10px] text-bolt-elements-textTertiary" title={selectedElement.oid}>
              {shortOid}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close visual inspector"
          className="rounded bg-bolt-elements-background-depth-1 p-1 text-bolt-elements-textSecondary transition-colors hover:bg-bolt-elements-background-depth-2 hover:text-bolt-elements-textPrimary"
        >
          ×
        </button>
      </header>

      <div className="space-y-3.5 overflow-y-auto p-3">
        {!isImage && (
          <div>
            <label className="block text-xs font-medium text-bolt-elements-textSecondary">
              Text Content
              <input
                value={textValue}
                disabled={selectedElement.hasChildElements}
                onChange={(event) => {
                  setTextValue(event.target.value);
                  onTextChange(event.target.value);
                }}
                className="mt-1 w-full rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 px-2.5 py-1.5 text-xs text-bolt-elements-textPrimary outline-none focus:border-bolt-elements-borderColorActive disabled:cursor-not-allowed disabled:opacity-50"
                aria-label="Element text content"
              />
            </label>
            <p className="mt-1 text-[10px] text-bolt-elements-textTertiary">
              {selectedElement.hasChildElements
                ? 'Text editing is disabled for elements containing nested markup.'
                : 'Double-click the element in preview to edit inline.'}
            </p>
          </div>
        )}

        {isImage && (
          <div className="space-y-2 rounded-lg border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2/60 p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-bolt-elements-textSecondary">Image Swapper</span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded border border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 px-2 py-0.5 text-[11px] font-medium text-bolt-elements-textPrimary hover:bg-bolt-elements-background-depth-3"
              >
                Upload
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="hidden"
                aria-label="Upload replacement image"
              />
            </div>
            <input
              type="text"
              value={srcValue}
              onChange={(event) => {
                setSrcValue(event.target.value);
                onSrcChange(event.target.value);
              }}
              placeholder="https://... or /assets/photo.png"
              aria-label="Image source URL"
              className="w-full rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-1 px-2 py-1.5 font-mono text-[11px] text-bolt-elements-textPrimary outline-none focus:border-bolt-elements-borderColorActive"
            />
          </div>
        )}

        <div className="space-y-3 border-t border-bolt-elements-borderColor pt-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-bolt-elements-textSecondary">Tailwind Controls</span>
            <span className="font-mono text-[10px] text-bolt-elements-textTertiary">
              Queue {pendingCount}/{MAX_PENDING_VISUAL_EDITS}
            </span>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] text-bolt-elements-textSecondary">
              <span>Text Color</span>
              <span className="font-mono text-[10px] text-bolt-elements-textTertiary">
                {activeTextColor || 'default'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {TAILWIND_TEXT_COLORS.map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  title={opt.className || 'Default'}
                  onClick={() => onTailwindChange('textColor', opt.className)}
                  className={classNames(
                    'h-5 w-5 rounded border transition-transform hover:scale-110',
                    activeTextColor === opt.className
                      ? 'border-bolt-elements-borderColorActive ring-1 ring-accent-500'
                      : 'border-bolt-elements-borderColor',
                  )}
                  style={{
                    backgroundColor: opt.cssValue || 'transparent',
                    backgroundImage: !opt.cssValue
                      ? 'linear-gradient(135deg, transparent 45%, #ef4444 45%, #ef4444 55%, transparent 55%)'
                      : undefined,
                  }}
                />
              ))}
              <input
                type="color"
                aria-label="Custom Tailwind text color"
                value={toColorInputValue(activeTextColor || selectedElement.styles.color || '#000000')}
                onChange={(event) => onTailwindChange('textColor', `text-[${event.target.value}]`)}
                className="h-5 w-6 cursor-pointer rounded border border-bolt-elements-borderColor bg-transparent p-0"
              />
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] text-bolt-elements-textSecondary">
              <span>Background</span>
              <span className="font-mono text-[10px] text-bolt-elements-textTertiary">
                {activeBgColor || 'default'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {TAILWIND_BG_COLORS.map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  title={opt.className || 'Default'}
                  onClick={() => onTailwindChange('bgColor', opt.className)}
                  className={classNames(
                    'h-5 w-5 rounded border transition-transform hover:scale-110',
                    activeBgColor === opt.className
                      ? 'border-bolt-elements-borderColorActive ring-1 ring-accent-500'
                      : 'border-bolt-elements-borderColor',
                  )}
                  style={{
                    backgroundColor: opt.cssValue && opt.cssValue !== 'transparent' ? opt.cssValue : 'transparent',
                    backgroundImage:
                      !opt.cssValue || opt.cssValue === 'transparent'
                        ? 'linear-gradient(135deg, transparent 45%, #94a3b8 45%, #94a3b8 55%, transparent 55%)'
                        : undefined,
                  }}
                />
              ))}
              <input
                type="color"
                aria-label="Custom Tailwind background color"
                value={toColorInputValue(activeBgColor || selectedElement.styles['background-color'] || '#ffffff')}
                onChange={(event) => onTailwindChange('bgColor', `bg-[${event.target.value}]`)}
                className="h-5 w-6 cursor-pointer rounded border border-bolt-elements-borderColor bg-transparent p-0"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="text-[11px] text-bolt-elements-textSecondary">
              Padding
              <select
                aria-label="Tailwind padding"
                value={activePadding}
                onChange={(event) => onTailwindChange('padding', event.target.value)}
                className="mt-1 w-full rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 px-2 py-1 font-mono text-[11px] text-bolt-elements-textPrimary outline-none focus:border-bolt-elements-borderColorActive"
              >
                {TAILWIND_PADDING_OPTIONS.map((opt) => (
                  <option key={opt.label} value={opt.className}>
                    {opt.label}
                  </option>
                ))}
                {activePadding && !TAILWIND_PADDING_OPTIONS.some((o) => o.className === activePadding) && (
                  <option value={activePadding}>{activePadding}</option>
                )}
              </select>
            </label>

            <label className="text-[11px] text-bolt-elements-textSecondary">
              Margin
              <select
                aria-label="Tailwind margin"
                value={activeMargin}
                onChange={(event) => onTailwindChange('margin', event.target.value)}
                className="mt-1 w-full rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 px-2 py-1 font-mono text-[11px] text-bolt-elements-textPrimary outline-none focus:border-bolt-elements-borderColorActive"
              >
                {TAILWIND_MARGIN_OPTIONS.map((opt) => (
                  <option key={opt.label} value={opt.className}>
                    {opt.label}
                  </option>
                ))}
                {activeMargin && !TAILWIND_MARGIN_OPTIONS.some((o) => o.className === activeMargin) && (
                  <option value={activeMargin}>{activeMargin}</option>
                )}
              </select>
            </label>

            <label className="text-[11px] text-bolt-elements-textSecondary">
              Font Size
              <select
                aria-label="Tailwind font size"
                value={activeFontSize}
                onChange={(event) => onTailwindChange('fontSize', event.target.value)}
                className="mt-1 w-full rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 px-2 py-1 font-mono text-[11px] text-bolt-elements-textPrimary outline-none focus:border-bolt-elements-borderColorActive"
              >
                {TAILWIND_FONT_SIZE_OPTIONS.map((opt) => (
                  <option key={opt.label} value={opt.className}>
                    {opt.label}
                  </option>
                ))}
                {activeFontSize && !TAILWIND_FONT_SIZE_OPTIONS.some((o) => o.className === activeFontSize) && (
                  <option value={activeFontSize}>{activeFontSize}</option>
                )}
              </select>
            </label>

            <label className="text-[11px] text-bolt-elements-textSecondary">
              Radius
              <select
                aria-label="Tailwind border radius"
                value={activeBorderRadius}
                onChange={(event) => onTailwindChange('borderRadius', event.target.value)}
                className="mt-1 w-full rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 px-2 py-1 font-mono text-[11px] text-bolt-elements-textPrimary outline-none focus:border-bolt-elements-borderColorActive"
              >
                {TAILWIND_RADIUS_OPTIONS.map((opt) => (
                  <option key={opt.label} value={opt.className}>
                    {opt.label}
                  </option>
                ))}
                {activeBorderRadius && !TAILWIND_RADIUS_OPTIONS.some((o) => o.className === activeBorderRadius) && (
                  <option value={activeBorderRadius}>{activeBorderRadius}</option>
                )}
              </select>
            </label>
          </div>

          <div className="rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 px-2 py-1.5">
            <div className="text-[10px] font-medium text-bolt-elements-textTertiary">className</div>
            <div className="mt-0.5 max-h-14 overflow-y-auto break-words font-mono text-[10px] text-bolt-elements-textPrimary">
              {currentClassName || '(none)'}
            </div>
          </div>
        </div>
      </div>

      <footer className="flex gap-2 border-t border-bolt-elements-borderColor p-2.5">
        <button
          type="button"
          onClick={onResetElement}
          className="flex-1 rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 px-2 py-1.5 text-xs font-medium text-bolt-elements-textPrimary transition-colors hover:bg-bolt-elements-background-depth-3"
        >
          Reset Element
        </button>
        <button
          type="button"
          onClick={onClose}
          className="flex-1 rounded-md border border-bolt-elements-borderColor bg-bolt-elements-background-depth-2 px-2 py-1.5 text-xs font-medium text-bolt-elements-textSecondary transition-colors hover:bg-bolt-elements-background-depth-3 hover:text-bolt-elements-textPrimary"
        >
          Done
        </button>
      </footer>
    </aside>
  );
};
