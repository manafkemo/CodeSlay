import { describe, expect, it } from 'vitest';
import { applyTailwindClass, extractTailwindClass, getPreviewCssForTailwind } from './tailwind-controls';

describe('tailwind-controls', () => {
  it('replaces conflicting Tailwind utilities without clobbering unrelated classes', () => {
    const initial = 'px-4 py-2 text-sm text-slate-900 bg-white rounded-md shadow';

    const withBg = applyTailwindClass(initial, 'bgColor', 'bg-blue-600');
    expect(withBg).toBe('px-4 py-2 text-sm text-slate-900 rounded-md shadow bg-blue-600');

    const withFontSize = applyTailwindClass(withBg, 'fontSize', 'text-xl');
    expect(withFontSize).toBe('px-4 py-2 text-slate-900 rounded-md shadow bg-blue-600 text-xl');

    const withTextColor = applyTailwindClass(withFontSize, 'textColor', 'text-[#112233]');
    expect(withTextColor).toBe('px-4 py-2 rounded-md shadow bg-blue-600 text-xl text-[#112233]');
  });

  it('extracts active Tailwind classes per category accurately', () => {
    const cls = 'flex items-center text-lg text-emerald-600 bg-[#ff00aa] p-6 m-4 rounded-xl';
    expect(extractTailwindClass(cls, 'fontSize')).toBe('text-lg');
    expect(extractTailwindClass(cls, 'textColor')).toBe('text-emerald-600');
    expect(extractTailwindClass(cls, 'bgColor')).toBe('bg-[#ff00aa]');
    expect(extractTailwindClass(cls, 'padding')).toBe('p-6');
    expect(extractTailwindClass(cls, 'margin')).toBe('m-4');
    expect(extractTailwindClass(cls, 'borderRadius')).toBe('rounded-xl');
  });

  it('resolves CSS preview values for standard and arbitrary Tailwind classes', () => {
    expect(getPreviewCssForTailwind('bgColor', 'bg-blue-600')).toEqual({
      property: 'background-color',
      value: '#2563eb',
    });
    expect(getPreviewCssForTailwind('textColor', 'text-[#123456]')).toEqual({
      property: 'color',
      value: '#123456',
    });
    expect(getPreviewCssForTailwind('borderRadius', 'rounded-xl')).toEqual({
      property: 'border-radius',
      value: '0.75rem',
    });
  });
});
