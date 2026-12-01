import { describe, expect, it } from 'vitest';
import { parseOid, patchFileAst } from './ast-patcher';
import type { PendingVisualEdit } from './visual-edits';

describe('ast-patcher', () => {
  it('parses relative path, line, and column from oid', () => {
    expect(parseOid('src/components/Hero.tsx:14:9')).toEqual({
      filePath: 'src/components/Hero.tsx',
      line: 14,
      column: 9,
    });
    expect(parseOid('C:\\app\\src\\App.tsx:3:5')).toEqual({
      filePath: 'C:/app/src/App.tsx',
      line: 3,
      column: 5,
    });
    expect(parseOid('invalid')).toBeNull();
  });

  it('patches plain text, image src, and composed Tailwind classes directly in AST', () => {
    const source = [
      'export function Hero() {',
      '  return (',
      '    <section className="p-4 bg-white rounded">',
      '      <h1>Welcome</h1>',
      '      <img src="/old.png" alt="Hero" />',
      '      <button>Go</button>',
      '    </section>',
      '  );',
      '}',
    ].join('\n');

    const edits: PendingVisualEdit[] = [
      {
        id: 'src/Hero.tsx:4:7::text',
        oid: 'src/Hero.tsx:4:7',
        tagName: 'H1',
        selector: 'h1',
        kind: 'text',
        controlKey: 'text',
        label: 'text',
        before: 'Welcome',
        after: 'Build Faster',
      },
      {
        id: 'src/Hero.tsx:5:7::src',
        oid: 'src/Hero.tsx:5:7',
        tagName: 'IMG',
        selector: 'img',
        kind: 'src',
        controlKey: 'src',
        label: 'src',
        before: '/old.png',
        after: '/new.png',
      },
      {
        id: 'src/Hero.tsx:3:5::tw::bgColor',
        oid: 'src/Hero.tsx:3:5',
        tagName: 'SECTION',
        selector: 'section',
        kind: 'tailwind',
        controlKey: 'bgColor',
        label: 'bg-slate-900',
        before: 'p-4 bg-white rounded',
        after: 'p-4 rounded bg-slate-900',
        category: 'bgColor',
        tailwindClass: 'bg-slate-900',
      },
      {
        id: 'src/Hero.tsx:3:5::tw::padding',
        oid: 'src/Hero.tsx:3:5',
        tagName: 'SECTION',
        selector: 'section',
        kind: 'tailwind',
        controlKey: 'padding',
        label: 'p-8',
        before: 'p-4 bg-white rounded',
        after: 'rounded bg-slate-900 p-8',
        category: 'padding',
        tailwindClass: 'p-8',
      },
      {
        id: 'src/Hero.tsx:6:7::tw::borderRadius',
        oid: 'src/Hero.tsx:6:7',
        tagName: 'BUTTON',
        selector: 'button',
        kind: 'tailwind',
        controlKey: 'borderRadius',
        label: 'rounded-xl',
        before: '',
        after: 'rounded-xl',
        category: 'borderRadius',
        tailwindClass: 'rounded-xl',
      },
    ];

    const result = patchFileAst(source, 'src/Hero.tsx', edits);

    expect(result.changed).toBe(true);
    expect(result.fallbackEdits).toHaveLength(0);
    expect(result.appliedEdits).toHaveLength(5);
    expect(result.code).toContain('<section className="rounded bg-slate-900 p-8">');
    expect(result.code).toContain('<h1>Build Faster</h1>');
    expect(result.code).toContain('<img src="/new.png" alt="Hero" />');
    expect(result.code).toContain('<button className="rounded-xl">Go</button>');
  });

  it('recovers when line numbers shift slightly within tolerance', () => {
    const source = [
      '// added comment 1',
      '// added comment 2',
      'export function Card() {',
      '  return <p className="text-sm">Old</p>;',
      '}',
    ].join('\n');

    const edits: PendingVisualEdit[] = [
      {
        id: 'src/Card.tsx:2:10::text',
        oid: 'src/Card.tsx:2:10',
        tagName: 'P',
        selector: 'p',
        kind: 'text',
        controlKey: 'text',
        label: 'text',
        before: 'Old',
        after: 'Updated',
      },
    ];

    const result = patchFileAst(source, 'src/Card.tsx', edits);

    expect(result.changed).toBe(true);
    expect(result.fallbackEdits).toHaveLength(0);
    expect(result.code).toContain('<p className="text-sm">Updated</p>');
  });

  it('routes dynamic className, dynamic src, and nested JSX text to fallbackEdits', () => {
    const source = [
      'export function Dynamic({ cls, img, count }: any) {',
      '  return (',
      '    <div className={cls}>',
      '      <span>Count: {count}</span>',
      '      <img src={img} />',
      '    </div>',
      '  );',
      '}',
    ].join('\n');

    const edits: PendingVisualEdit[] = [
      {
        id: 'src/Dynamic.tsx:3:5::tw::bgColor',
        oid: 'src/Dynamic.tsx:3:5',
        tagName: 'DIV',
        selector: 'div',
        kind: 'tailwind',
        controlKey: 'bgColor',
        label: 'bg-blue-600',
        before: 'flex',
        after: 'flex bg-blue-600',
        category: 'bgColor',
        tailwindClass: 'bg-blue-600',
      },
      {
        id: 'src/Dynamic.tsx:4:7::text',
        oid: 'src/Dynamic.tsx:4:7',
        tagName: 'SPAN',
        selector: 'span',
        kind: 'text',
        controlKey: 'text',
        label: 'text',
        before: 'Count: 1',
        after: 'Total: 1',
      },
      {
        id: 'src/Dynamic.tsx:5:7::src',
        oid: 'src/Dynamic.tsx:5:7',
        tagName: 'IMG',
        selector: 'img',
        kind: 'src',
        controlKey: 'src',
        label: 'src',
        before: '/a.png',
        after: '/b.png',
      },
    ];

    const result = patchFileAst(source, 'src/Dynamic.tsx', edits);

    expect(result.changed).toBe(false);
    expect(result.appliedEdits).toHaveLength(0);
    expect(result.fallbackEdits.map((f) => f.reason)).toEqual([
      'dynamic-className-expression',
      'non-static-text-children',
      'dynamic-src-expression',
    ]);
  });
});
