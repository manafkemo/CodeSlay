import type { TailwindControlCategory } from './tailwind-controls';

export const MAX_PENDING_VISUAL_EDITS = 5;

export const VISUAL_EDITS_PROMPT_PREFIX =
  'Apply these batched CodeSlay visual edits directly to the corresponding JSX/TSX elements in the project source';

export type VisualEditKind = 'text' | 'tailwind' | 'src';

export interface PendingVisualEdit {
  id: string;
  oid: string;
  tagName: string;
  selector: string;
  kind: VisualEditKind;
  controlKey: string;
  label: string;
  before: string;
  after: string;
  category?: TailwindControlCategory;
  tailwindClass?: string;
}

export function upsertPendingVisualEdit(
  queue: PendingVisualEdit[],
  incoming: PendingVisualEdit,
): { queue: PendingVisualEdit[]; limitReached: boolean } {
  const existingIndex = queue.findIndex((item) => item.id === incoming.id);

  // Revert edit if it returned to original state
  if (incoming.after === incoming.before) {
    if (existingIndex === -1) {
      return { queue, limitReached: false };
    }

    return {
      queue: queue.filter((_, idx) => idx !== existingIndex),
      limitReached: false,
    };
  }

  if (existingIndex !== -1) {
    const next = [...queue];
    next[existingIndex] = {
      ...incoming,
      before: queue[existingIndex].before,
    };

    return { queue: next, limitReached: false };
  }

  if (queue.length >= MAX_PENDING_VISUAL_EDITS) {
    return { queue, limitReached: true };
  }

  return {
    queue: [...queue, incoming],
    limitReached: false,
  };
}

export function formatVisualEditsPrompt(edits: PendingVisualEdit[]): string {
  const lines = edits.map((edit, index) => {
    const target = edit.oid ? `oid="${edit.oid}"` : `selector="${edit.selector}"`;
    const tag = `<${edit.tagName.toLowerCase()}>`;

    if (edit.kind === 'text') {
      return `${index + 1}. [${target}] ${tag} — Change text from ${JSON.stringify(edit.before)} to ${JSON.stringify(edit.after)}.`;
    }

    if (edit.kind === 'src') {
      return `${index + 1}. [${target}] ${tag} — Change image src from ${JSON.stringify(edit.before)} to ${JSON.stringify(edit.after)}.`;
    }

    return `${index + 1}. [${target}] ${tag} (${edit.controlKey}) — Update Tailwind className from ${JSON.stringify(edit.before)} to ${JSON.stringify(edit.after)} (applied ${edit.tailwindClass || 'default'}).`;
  });

  return [
    `${VISUAL_EDITS_PROMPT_PREFIX} (using the file:line:column in each oid to locate the exact element, and keeping all other code untouched):`,
    ...lines,
  ].join('\n');
}
