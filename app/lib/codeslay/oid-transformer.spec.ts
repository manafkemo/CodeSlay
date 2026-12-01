import { describe, expect, it } from 'vitest';
import { injectOidAttributes, shouldTransformOidFile, toRelativeSourcePath } from './oid-transformer';
import { codeslayOidPlugin } from './vite-plugin-oid';

describe('oid-transformer', () => {
  it('only transforms .jsx/.tsx files inside /src and excludes node_modules, vendor, and non-src files', () => {
    expect(shouldTransformOidFile('/home/project/src/App.tsx', '/home/project')).toBe(true);
    expect(shouldTransformOidFile('/home/project/src/Button.jsx?t=123', '/home/project')).toBe(true);
    expect(shouldTransformOidFile('/home/project/src/utils.ts', '/home/project')).toBe(false);
    expect(shouldTransformOidFile('/home/project/src/legacy.js', '/home/project')).toBe(false);
    expect(shouldTransformOidFile('/home/project/pages/Home.tsx', '/home/project')).toBe(false);
    expect(shouldTransformOidFile('/home/project/vendor/Widget.tsx', '/home/project')).toBe(false);
    expect(shouldTransformOidFile('/home/project/src/vendor/Widget.tsx', '/home/project')).toBe(false);
    expect(shouldTransformOidFile('/home/project/node_modules/pkg/index.tsx', '/home/project')).toBe(false);
    expect(shouldTransformOidFile('\0virtual:module.tsx', '/home/project')).toBe(false);
  });

  it('normalizes relative source paths against project root', () => {
    expect(toRelativeSourcePath('/home/project/src/App.tsx', '/home/project')).toBe('src/App.tsx');
    expect(toRelativeSourcePath('C:\\project\\src\\App.tsx', 'C:\\project')).toBe('src/App.tsx');
  });

  it('injects data-cs-oid with relative file path, line, and 1-based column onto JSX opening elements', () => {
    const code = [
      'export function App() {',
      '  return (',
      '    <div className="p-4">',
      '      <h1>Hello</h1>',
      '      <img src="/logo.png" />',
      '    </div>',
      '  );',
      '}',
    ].join('\n');

    const result = injectOidAttributes(code, '/home/project/src/App.tsx', { root: '/home/project' });

    expect(result).not.toBeNull();
    expect(result!.code).toContain('<div data-cs-oid="src/App.tsx:3:5" className="p-4">');
    expect(result!.code).toContain('<h1 data-cs-oid="src/App.tsx:4:7">Hello</h1>');
    expect(result!.code).toContain('<img data-cs-oid="src/App.tsx:5:7" src="/logo.png" />');
    expect(result!.map).toBeDefined();
    expect(result!.map.mappings).toBeTruthy();
  });

  it('excludes shorthand, named, and namespaced React Fragments', () => {
    const code = [
      "import React, { Fragment } from 'react';",
      'export function List() {',
      '  return (',
      '    <>',
      '      <Fragment>',
      '        <span>One</span>',
      '      </Fragment>',
      '      <React.Fragment key="two">',
      '        <span>Two</span>',
      '      </React.Fragment>',
      '    </>',
      '  );',
      '}',
    ].join('\n');

    const result = injectOidAttributes(code, '/home/project/src/List.tsx', { root: '/home/project' });

    expect(result).not.toBeNull();
    expect(result!.code).toContain('<>');
    expect(result!.code).toContain('<Fragment>');
    expect(result!.code).toContain('<React.Fragment key="two">');
    expect(result!.code).toContain('<span data-cs-oid="src/List.tsx:6:9">One</span>');
    expect(result!.code).toContain('<span data-cs-oid="src/List.tsx:9:9">Two</span>');
  });

  it('places data-cs-oid after TypeScript JSX type arguments and avoids duplicate attributes', () => {
    const code = [
      'export function Demo() {',
      '  return (',
      '    <div>',
      '      <Table<Row> rows={[]} />',
      '      <p data-cs-oid="custom">Keep</p>',
      '    </div>',
      '  );',
      '}',
    ].join('\n');

    const result = injectOidAttributes(code, '/home/project/src/Demo.tsx', { root: '/home/project' });

    expect(result).not.toBeNull();
    expect(result!.code).toContain('<Table<Row> data-cs-oid="src/Demo.tsx:4:7" rows={[]} />');
    expect(result!.code).toContain('<p data-cs-oid="custom">Keep</p>');
  });

  it('caches Vite plugin transform results by source content', () => {
    const plugin = codeslayOidPlugin({ root: '/home/project' });
    const code = 'export const Btn = () => <button>Hi</button>;';

    const first = plugin.transform(code, '/home/project/src/Btn.tsx');
    const second = plugin.transform(code, '/home/project/src/Btn.tsx?v=2');

    expect(first).not.toBeNull();
    expect(second).toBe(first);

    const updated = plugin.transform('export const Btn = () => <button>Next</button>;', '/home/project/src/Btn.tsx');
    expect(updated).not.toBe(first);
    expect(updated?.code).toContain('data-cs-oid="src/Btn.tsx:1:26"');
  });
});
