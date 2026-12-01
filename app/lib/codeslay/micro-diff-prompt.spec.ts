import { describe, expect, it, vi } from 'vitest';
import { applyVisualEditsHybrid } from './micro-diff-prompt';
import type { PendingVisualEdit } from './visual-edits';

describe('hybrid visual edits orchestrator', () => {
  it('applies purely deterministic edits directly with zero LLM prompt', async () => {
    const files: Record<string, string> = {
      'src/App.tsx': ['export function App() {', '  return <button className="p-2 bg-white">Click</button>;', '}'].join(
        '\n',
      ),
    };
    const writeFile = vi.fn(async (path: string, content: string) => {
      files[path] = content;
    });

    const edits: PendingVisualEdit[] = [
      {
        id: 'src/App.tsx:2:10::tw::bgColor',
        oid: 'src/App.tsx:2:10',
        tagName: 'BUTTON',
        selector: 'button',
        kind: 'tailwind',
        controlKey: 'bgColor',
        label: 'bg-blue-600',
        before: 'p-2 bg-white',
        after: 'p-2 bg-blue-600',
        category: 'bgColor',
        tailwindClass: 'bg-blue-600',
      },
      {
        id: 'src/App.tsx:2:10::text',
        oid: 'src/App.tsx:2:10',
        tagName: 'BUTTON',
        selector: 'button',
        kind: 'text',
        controlKey: 'text',
        label: 'text',
        before: 'Click',
        after: 'Submit',
      },
    ];

    const result = await applyVisualEditsHybrid(edits, {
      readFile: (path) => files[path],
      writeFile,
    });

    expect(result.microDiffPrompt).toBeNull();
    expect(result.fallbackEdits).toHaveLength(0);
    expect(result.appliedEdits).toHaveLength(2);
    expect(result.updatedFiles).toEqual(['src/App.tsx']);
    expect(writeFile).toHaveBeenCalledOnce();
    expect(files['src/App.tsx']).toContain('<button className="p-2 bg-blue-600">Submit</button>');
  });

  it('applies deterministic edits and emits a compact targeted-snippet micro-diff prompt for complex edits', async () => {
    const longPrefix = Array.from({ length: 20 }, (_, i) => `// line ${i + 1}`).join('\n');

    const files: Record<string, string> = {
      'src/Page.tsx': [
        longPrefix,
        'export function Page({ active }: { active: boolean }) {',
        '  return (',
        '    <div className={active ? "bg-blue-500" : "bg-gray-200"}>',
        '      <p className="text-sm">Static</p>',
        '    </div>',
        '  );',
        '}',
      ].join('\n'),
    };
    const writeFile = vi.fn(async (path: string, content: string) => {
      files[path] = content;
    });

    const edits: PendingVisualEdit[] = [
      {
        id: 'src/Page.tsx:24:7::text',
        oid: 'src/Page.tsx:24:7',
        tagName: 'P',
        selector: 'p',
        kind: 'text',
        controlKey: 'text',
        label: 'text',
        before: 'Static',
        after: 'Updated Static',
      },
      {
        id: 'src/Page.tsx:23:5::tw::bgColor',
        oid: 'src/Page.tsx:23:5',
        tagName: 'DIV',
        selector: 'div',
        kind: 'tailwind',
        controlKey: 'bgColor',
        label: 'bg-emerald-600',
        before: 'bg-gray-200',
        after: 'bg-emerald-600',
        category: 'bgColor',
        tailwindClass: 'bg-emerald-600',
      },
    ];

    const result = await applyVisualEditsHybrid(edits, {
      readFile: (path) => files[path],
      writeFile,
    });

    expect(result.appliedEdits).toHaveLength(1);
    expect(result.fallbackEdits).toHaveLength(1);
    expect(files['src/Page.tsx']).toContain('<p className="text-sm">Updated Static</p>');
    expect(result.microDiffPrompt).not.toBeNull();
    expect(result.microDiffPrompt).toContain('minimal unified-diff / targeted line edits');
    expect(result.microDiffPrompt).toContain('File: `src/Page.tsx`');
    expect(result.microDiffPrompt).toContain('23 |     <div className={active ? "bg-blue-500" : "bg-gray-200"}>');
    expect(result.microDiffPrompt).not.toContain('// line 1\n');
  });

  it('captures write errors cleanly without crashing', async () => {
    const files: Record<string, string> = {
      'src/Locked.tsx': 'export const Locked = () => <p>Hello</p>;',
    };

    const result = await applyVisualEditsHybrid(
      [
        {
          id: 'src/Locked.tsx:1:29::text',
          oid: 'src/Locked.tsx:1:29',
          tagName: 'P',
          selector: 'p',
          kind: 'text',
          controlKey: 'text',
          label: 'text',
          before: 'Hello',
          after: 'World',
        },
      ],
      {
        readFile: (path) => files[path],
        writeFile: async () => {
          throw new Error('Cannot write a locked file');
        },
      },
    );

    expect(result.errors).toEqual(['src/Locked.tsx: Cannot write a locked file']);
    expect(result.appliedEdits).toHaveLength(0);
    expect(result.fallbackEdits).toHaveLength(1);
  });
});
