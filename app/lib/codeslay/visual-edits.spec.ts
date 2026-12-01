import { describe, expect, it } from 'vitest';
import {
  formatVisualEditsPrompt,
  MAX_PENDING_VISUAL_EDITS,
  upsertPendingVisualEdit,
  type PendingVisualEdit,
} from './visual-edits';

function makeEdit(index: number, overrides: Partial<PendingVisualEdit> = {}): PendingVisualEdit {
  return {
    id: `src/App.tsx:${index}:5::tw::bgColor`,
    oid: `src/App.tsx:${index}:5`,
    tagName: 'BUTTON',
    selector: 'button',
    kind: 'tailwind',
    controlKey: 'bgColor',
    label: `bg-blue-${index}00`,
    before: 'bg-slate-900',
    after: `bg-blue-${index}00`,
    category: 'bgColor',
    tailwindClass: `bg-blue-${index}00`,
    ...overrides,
  };
}

describe('visual-edits queue', () => {
  it('batches up to 5 edits and rejects a 6th distinct edit', () => {
    let queue: PendingVisualEdit[] = [];

    for (let i = 1; i <= MAX_PENDING_VISUAL_EDITS; i++) {
      const res = upsertPendingVisualEdit(queue, makeEdit(i));
      expect(res.limitReached).toBe(false);
      queue = res.queue;
    }

    expect(queue).toHaveLength(5);

    const overflow = upsertPendingVisualEdit(queue, makeEdit(6));
    expect(overflow.limitReached).toBe(true);
    expect(overflow.queue).toHaveLength(5);
  });

  it('coalesces repeated edits to the same element and control key while preserving original before value', () => {
    const first = upsertPendingVisualEdit([], makeEdit(1, { after: 'bg-blue-600' }));
    const second = upsertPendingVisualEdit(first.queue, makeEdit(1, { before: 'bg-blue-600', after: 'bg-rose-600' }));

    expect(second.queue).toHaveLength(1);
    expect(second.queue[0].before).toBe('bg-slate-900');
    expect(second.queue[0].after).toBe('bg-rose-600');
  });

  it('removes an edit automatically when reverted back to its original value', () => {
    const first = upsertPendingVisualEdit([], makeEdit(1, { before: 'bg-slate-900', after: 'bg-blue-600' }));

    const reverted = upsertPendingVisualEdit(
      first.queue,
      makeEdit(1, { before: 'bg-slate-900', after: 'bg-slate-900' }),
    );

    expect(reverted.queue).toHaveLength(0);
  });

  it('formats batched visual edits with oid, text, tailwind, and image src details', () => {
    const prompt = formatVisualEditsPrompt([
      makeEdit(12, { kind: 'text', controlKey: 'text', before: 'Click me', after: 'Get Started' }),
      makeEdit(14, { kind: 'src', tagName: 'IMG', controlKey: 'src', before: '/old.png', after: '/new.png' }),
      makeEdit(16),
    ]);

    expect(prompt).toContain('oid="src/App.tsx:12:5"');
    expect(prompt).toContain('Change text from "Click me" to "Get Started"');
    expect(prompt).toContain('Change image src from "/old.png" to "/new.png"');
    expect(prompt).toContain('Update Tailwind className');
  });
});
