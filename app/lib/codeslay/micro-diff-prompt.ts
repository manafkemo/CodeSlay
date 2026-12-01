import { parseOid, patchFileAst, type FallbackVisualEdit } from './ast-patcher';
import { VISUAL_EDITS_PROMPT_PREFIX, type PendingVisualEdit } from './visual-edits';

export interface VisualEditFileIO {
  readFile: (relativePath: string) => string | undefined;
  writeFile: (relativePath: string, content: string) => Promise<void>;
}

export interface HybridVisualEditResult {
  appliedEdits: PendingVisualEdit[];
  fallbackEdits: FallbackVisualEdit[];
  updatedFiles: string[];
  microDiffPrompt: string | null;
  errors: string[];
}

interface LineWindow {
  start: number;
  end: number;
}

function mergeLineWindows(windows: LineWindow[]): LineWindow[] {
  if (windows.length === 0) {
    return [];
  }

  const sorted = [...windows].sort((a, b) => a.start - b.start);
  const merged: LineWindow[] = [sorted[0]];

  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];

    if (curr.start <= prev.end + 1) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }

  return merged;
}

function extractTargetedSnippets(content: string, targetLines: number[], contextRadius = 8): string {
  const lines = content.split(/\r?\n/);

  if (targetLines.length === 0) {
    return '';
  }

  const windows = mergeLineWindows(
    targetLines.map((line) => ({
      start: Math.max(1, line - contextRadius),
      end: Math.min(lines.length, line + contextRadius),
    })),
  );

  return windows
    .map((win) => {
      const width = String(win.end).length;

      const body = lines
        .slice(win.start - 1, win.end)
        .map((text, idx) => `${String(win.start + idx).padStart(width, ' ')} | ${text}`)
        .join('\n');

      return `Lines ${win.start}-${win.end}:\n\`\`\`\n${body}\n\`\`\``;
    })
    .join('\n');
}

function formatSingleFallbackEdit(item: FallbackVisualEdit, index: number): string {
  const { edit, reason } = item;
  const target = edit.oid ? `oid="${edit.oid}"` : `selector="${edit.selector}"`;
  const tag = `<${edit.tagName.toLowerCase()}>`;

  if (edit.kind === 'text') {
    return `${index + 1}. [${target}] ${tag} (${reason}) — Change text from ${JSON.stringify(edit.before)} to ${JSON.stringify(edit.after)}.`;
  }

  if (edit.kind === 'src') {
    return `${index + 1}. [${target}] ${tag} (${reason}) — Change src from ${JSON.stringify(edit.before)} to ${JSON.stringify(edit.after)}.`;
  }

  return `${index + 1}. [${target}] ${tag} (${edit.controlKey}, ${reason}) — Update className toward ${JSON.stringify(edit.tailwindClass || edit.after)}.`;
}

export function buildMicroDiffPrompt(
  fallbackEdits: FallbackVisualEdit[],
  readFile: (relativePath: string) => string | undefined,
  contextRadius = 8,
): string {
  const fileLinesMap = new Map<string, Set<number>>();

  for (const { edit } of fallbackEdits) {
    const parsed = parseOid(edit.oid);

    if (!parsed) {
      continue;
    }

    const lines = fileLinesMap.get(parsed.filePath) ?? new Set<number>();
    lines.add(parsed.line);
    fileLinesMap.set(parsed.filePath, lines);
  }

  const snippetBlocks: string[] = [];

  for (const [filePath, lineSet] of fileLinesMap) {
    const content = readFile(filePath);

    if (content === undefined) {
      continue;
    }

    const snippets = extractTargetedSnippets(content, [...lineSet], contextRadius);

    if (snippets) {
      snippetBlocks.push(`File: \`${filePath}\`\n${snippets}`);
    }
  }

  const editList = fallbackEdits.map((item, idx) => formatSingleFallbackEdit(item, idx)).join('\n');

  const sections = [
    `${VISUAL_EDITS_PROMPT_PREFIX}. Apply ONLY minimal unified-diff / targeted line edits to the snippets below—do NOT rewrite full files.`,
    '',
    '### Queued Visual Edits',
    editList,
  ];

  if (snippetBlocks.length > 0) {
    sections.push('', '### Targeted File Snippets', snippetBlocks.join('\n\n'));
  }

  return sections.join('\n');
}

export async function applyVisualEditsHybrid(
  edits: PendingVisualEdit[],
  io: VisualEditFileIO,
): Promise<HybridVisualEditResult> {
  const editsByFile = new Map<string, PendingVisualEdit[]>();
  const fallbackEdits: FallbackVisualEdit[] = [];
  const appliedEdits: PendingVisualEdit[] = [];
  const updatedFiles: string[] = [];
  const errors: string[] = [];

  for (const edit of edits) {
    const parsed = parseOid(edit.oid);

    if (!parsed) {
      fallbackEdits.push({ edit, reason: 'missing-or-invalid-oid' });
      continue;
    }

    const list = editsByFile.get(parsed.filePath) ?? [];
    list.push(edit);
    editsByFile.set(parsed.filePath, list);
  }

  for (const [filePath, fileEdits] of editsByFile) {
    const originalCode = io.readFile(filePath);

    if (originalCode === undefined) {
      for (const edit of fileEdits) {
        fallbackEdits.push({ edit, reason: 'file-not-found-in-store' });
      }

      continue;
    }

    const result = patchFileAst(originalCode, filePath, fileEdits);
    fallbackEdits.push(...result.fallbackEdits);

    if (result.appliedEdits.length === 0) {
      continue;
    }

    if (result.changed) {
      try {
        await io.writeFile(filePath, result.code);
        updatedFiles.push(filePath);
        appliedEdits.push(...result.appliedEdits);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to write patched file';
        errors.push(`${filePath}: ${message}`);

        for (const edit of result.appliedEdits) {
          fallbackEdits.push({ edit, reason: 'write-failed' });
        }
      }
    } else {
      appliedEdits.push(...result.appliedEdits);
    }
  }

  const microDiffPrompt = fallbackEdits.length > 0 ? buildMicroDiffPrompt(fallbackEdits, io.readFile) : null;

  return {
    appliedEdits,
    fallbackEdits,
    updatedFiles,
    microDiffPrompt,
    errors,
  };
}
