export type TailwindControlCategory = 'textColor' | 'bgColor' | 'padding' | 'margin' | 'fontSize' | 'borderRadius';

export interface TailwindOption {
  label: string;
  className: string;
  cssValue: string;
}

export const TAILWIND_TEXT_COLORS: TailwindOption[] = [
  { label: 'Default', className: '', cssValue: '' },
  { label: 'Slate 900', className: 'text-slate-900', cssValue: '#0f172a' },
  { label: 'Gray 600', className: 'text-gray-600', cssValue: '#4b5563' },
  { label: 'White', className: 'text-white', cssValue: '#ffffff' },
  { label: 'Blue 600', className: 'text-blue-600', cssValue: '#2563eb' },
  { label: 'Emerald 600', className: 'text-emerald-600', cssValue: '#059669' },
  { label: 'Amber 600', className: 'text-amber-600', cssValue: '#d97706' },
  { label: 'Rose 600', className: 'text-rose-600', cssValue: '#e11d48' },
  { label: 'Violet 600', className: 'text-violet-600', cssValue: '#7c3aed' },
];

export const TAILWIND_BG_COLORS: TailwindOption[] = [
  { label: 'Default', className: '', cssValue: '' },
  { label: 'Transparent', className: 'bg-transparent', cssValue: 'transparent' },
  { label: 'White', className: 'bg-white', cssValue: '#ffffff' },
  { label: 'Slate 50', className: 'bg-slate-50', cssValue: '#f8fafc' },
  { label: 'Slate 900', className: 'bg-slate-900', cssValue: '#0f172a' },
  { label: 'Blue 600', className: 'bg-blue-600', cssValue: '#2563eb' },
  { label: 'Emerald 600', className: 'bg-emerald-600', cssValue: '#059669' },
  { label: 'Amber 500', className: 'bg-amber-500', cssValue: '#f59e0b' },
  { label: 'Rose 600', className: 'bg-rose-600', cssValue: '#e11d48' },
  { label: 'Lime 400', className: 'bg-lime-400', cssValue: '#a3e635' },
];

export const TAILWIND_PADDING_OPTIONS: TailwindOption[] = [
  { label: 'Default', className: '', cssValue: '' },
  { label: 'p-0 (0px)', className: 'p-0', cssValue: '0px' },
  { label: 'p-1 (4px)', className: 'p-1', cssValue: '0.25rem' },
  { label: 'p-2 (8px)', className: 'p-2', cssValue: '0.5rem' },
  { label: 'p-3 (12px)', className: 'p-3', cssValue: '0.75rem' },
  { label: 'p-4 (16px)', className: 'p-4', cssValue: '1rem' },
  { label: 'p-6 (24px)', className: 'p-6', cssValue: '1.5rem' },
  { label: 'p-8 (32px)', className: 'p-8', cssValue: '2rem' },
  { label: 'p-12 (48px)', className: 'p-12', cssValue: '3rem' },
];

export const TAILWIND_MARGIN_OPTIONS: TailwindOption[] = [
  { label: 'Default', className: '', cssValue: '' },
  { label: 'm-0 (0px)', className: 'm-0', cssValue: '0px' },
  { label: 'm-1 (4px)', className: 'm-1', cssValue: '0.25rem' },
  { label: 'm-2 (8px)', className: 'm-2', cssValue: '0.5rem' },
  { label: 'm-3 (12px)', className: 'm-3', cssValue: '0.75rem' },
  { label: 'm-4 (16px)', className: 'm-4', cssValue: '1rem' },
  { label: 'm-6 (24px)', className: 'm-6', cssValue: '1.5rem' },
  { label: 'm-8 (32px)', className: 'm-8', cssValue: '2rem' },
  { label: 'm-auto', className: 'm-auto', cssValue: 'auto' },
];

export const TAILWIND_FONT_SIZE_OPTIONS: TailwindOption[] = [
  { label: 'Default', className: '', cssValue: '' },
  { label: 'XS (12px)', className: 'text-xs', cssValue: '0.75rem' },
  { label: 'SM (14px)', className: 'text-sm', cssValue: '0.875rem' },
  { label: 'Base (16px)', className: 'text-base', cssValue: '1rem' },
  { label: 'LG (18px)', className: 'text-lg', cssValue: '1.125rem' },
  { label: 'XL (20px)', className: 'text-xl', cssValue: '1.25rem' },
  { label: '2XL (24px)', className: 'text-2xl', cssValue: '1.5rem' },
  { label: '3XL (30px)', className: 'text-3xl', cssValue: '1.875rem' },
  { label: '4XL (36px)', className: 'text-4xl', cssValue: '2.25rem' },
];

export const TAILWIND_RADIUS_OPTIONS: TailwindOption[] = [
  { label: 'Default', className: '', cssValue: '' },
  { label: 'None', className: 'rounded-none', cssValue: '0px' },
  { label: 'SM', className: 'rounded-sm', cssValue: '0.125rem' },
  { label: 'Rounded', className: 'rounded', cssValue: '0.25rem' },
  { label: 'MD', className: 'rounded-md', cssValue: '0.375rem' },
  { label: 'LG', className: 'rounded-lg', cssValue: '0.5rem' },
  { label: 'XL', className: 'rounded-xl', cssValue: '0.75rem' },
  { label: '2XL', className: 'rounded-2xl', cssValue: '1rem' },
  { label: 'Full', className: 'rounded-full', cssValue: '9999px' },
];

const FONT_SIZE_TOKEN_RE = /^text-(?:xs|sm|base|lg|xl|[2-9]xl|\[[0-9.]+(?:px|rem|em)\])$/;
const TEXT_ALIGN_RE = /^text-(?:left|center|right|justify|start|end)$/;

const TEXT_COLOR_RE =
  /^text-(?:inherit|current|transparent|black|white|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(?:-\d{2,3})?(?:\/\d{1,3})?$|^text-\[(?:#[\da-fA-F]{3,8}|rgb\([^)]+\)|hsl\([^)]+\))\]$/;
const BG_COLOR_RE =
  /^bg-(?:inherit|current|transparent|black|white|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(?:-\d{2,3})?(?:\/\d{1,3})?$|^bg-\[(?:#[\da-fA-F]{3,8}|rgb\([^)]+\)|hsl\([^)]+\))\]$/;

const PADDING_RE = /^p(?:[xytrblse])?-(?:\d+(?:\.\d+)?|px|\[[^\]]+\])$/;
const MARGIN_RE = /^-?m(?:[xytrblse])?-(?:\d+(?:\.\d+)?|px|auto|\[[^\]]+\])$/;
const RADIUS_RE = /^rounded(?:-(?:none|sm|md|lg|xl|2xl|3xl|full|\[[^\]]+\]))?$/;

function matchesCategory(token: string, category: TailwindControlCategory): boolean {
  switch (category) {
    case 'textColor':
      return TEXT_COLOR_RE.test(token) && !FONT_SIZE_TOKEN_RE.test(token) && !TEXT_ALIGN_RE.test(token);
    case 'bgColor':
      return BG_COLOR_RE.test(token);
    case 'padding':
      return PADDING_RE.test(token);
    case 'margin':
      return MARGIN_RE.test(token);
    case 'fontSize':
      return FONT_SIZE_TOKEN_RE.test(token);
    case 'borderRadius':
      return RADIUS_RE.test(token);
    default:
      return false;
  }
}

export function extractTailwindClass(className: string, category: TailwindControlCategory): string {
  const tokens = className.trim().split(/\s+/).filter(Boolean);

  for (let i = tokens.length - 1; i >= 0; i--) {
    if (matchesCategory(tokens[i], category)) {
      return tokens[i];
    }
  }

  return '';
}

export function applyTailwindClass(
  existingClassName: string,
  category: TailwindControlCategory,
  nextClass: string,
): string {
  const tokens = existingClassName
    .trim()
    .split(/\s+/)
    .filter((token) => Boolean(token) && !matchesCategory(token, category));

  if (nextClass.trim()) {
    tokens.push(nextClass.trim());
  }

  return tokens.join(' ');
}

export function getPreviewCssForTailwind(
  category: TailwindControlCategory,
  tailwindClass: string,
): {
  property: string;
  value: string;
} {
  const propertyMap: Record<TailwindControlCategory, string> = {
    textColor: 'color',
    bgColor: 'background-color',
    padding: 'padding',
    margin: 'margin',
    fontSize: 'font-size',
    borderRadius: 'border-radius',
  };

  const property = propertyMap[category];
  const trimmed = tailwindClass.trim();

  if (!trimmed) {
    return { property, value: '' };
  }

  const allOptions = [
    ...TAILWIND_TEXT_COLORS,
    ...TAILWIND_BG_COLORS,
    ...TAILWIND_PADDING_OPTIONS,
    ...TAILWIND_MARGIN_OPTIONS,
    ...TAILWIND_FONT_SIZE_OPTIONS,
    ...TAILWIND_RADIUS_OPTIONS,
  ];

  const matched = allOptions.find((opt) => opt.className === trimmed);

  if (matched) {
    return { property, value: matched.cssValue };
  }

  const arbitraryMatch = /\[([^\]]+)\]$/.exec(trimmed);

  if (arbitraryMatch) {
    return { property, value: arbitraryMatch[1] };
  }

  return { property, value: '' };
}
