import { parse } from '@babel/parser';
import MagicString from 'magic-string';

export interface OidTransformResult {
  code: string;
  map: ReturnType<MagicString['generateMap']>;
}

export interface OidTransformOptions {
  root?: string;
}

interface AstLocation {
  start: {
    line: number;
    column: number;
  };
}

interface JsxNameNode {
  type: string;
  name?: string;
  end?: number | null;
  property?: JsxNameNode;
}

interface JsxAttributeNode {
  type: string;
  name?: {
    type: string;
    name?: string;
  };
}

interface JsxOpeningElementNode {
  type: 'JSXOpeningElement';
  name: JsxNameNode;
  typeParameters?: { end?: number | null } | null;
  typeArguments?: { end?: number | null } | null;
  attributes?: JsxAttributeNode[];
  loc?: AstLocation | null;
}

const JSX_FILE_RE = /\.[jt]sx$/i;
const TS_JSX_FILE_RE = /\.tsx$/i;
const SRC_PATH_RE = /(?:^|\/)src\//;
const EXCLUDED_PATH_RE = /(?:^|\/)(?:node_modules|vendor|dist|build|\.vite)\//;
const ATTRIBUTE_NAME = 'data-cs-oid';

function normalizeSlashes(value: string): string {
  return value.replace(/\\/g, '/');
}

export function toRelativeSourcePath(filePath: string, root?: string): string {
  const cleanPath = normalizeSlashes(filePath.split('?')[0]);

  if (root) {
    const normalizedRoot = normalizeSlashes(root).replace(/\/+$/, '');

    if (normalizedRoot && cleanPath.startsWith(`${normalizedRoot}/`)) {
      return cleanPath.slice(normalizedRoot.length + 1);
    }
  }

  return cleanPath.replace(/^\.\//, '').replace(/^\/+/, '');
}

export function shouldTransformOidFile(id: string, root?: string): boolean {
  if (!id || id.startsWith('\0')) {
    return false;
  }

  const cleanId = normalizeSlashes(id.split('?')[0]);

  if (!JSX_FILE_RE.test(cleanId) || /\.d\.tsx$/i.test(cleanId)) {
    return false;
  }

  if (EXCLUDED_PATH_RE.test(cleanId)) {
    return false;
  }

  const relativePath = toRelativeSourcePath(cleanId, root);

  if (EXCLUDED_PATH_RE.test(relativePath)) {
    return false;
  }

  return SRC_PATH_RE.test(relativePath);
}

function isFragmentOpeningElement(node: JsxOpeningElementNode): boolean {
  const { name } = node;

  if (name.type === 'JSXIdentifier' && name.name === 'Fragment') {
    return true;
  }

  if (
    name.type === 'JSXMemberExpression' &&
    name.property?.type === 'JSXIdentifier' &&
    name.property.name === 'Fragment'
  ) {
    return true;
  }

  return false;
}

function hasOidAttribute(node: JsxOpeningElementNode): boolean {
  return Boolean(
    node.attributes?.some(
      (attr) =>
        attr.type === 'JSXAttribute' && attr.name?.type === 'JSXIdentifier' && attr.name.name === ATTRIBUTE_NAME,
    ),
  );
}

function collectJsxOpeningElements(node: unknown, out: JsxOpeningElementNode[]): void {
  if (!node || typeof node !== 'object') {
    return;
  }

  if (Array.isArray(node)) {
    for (const item of node) {
      collectJsxOpeningElements(item, out);
    }

    return;
  }

  const record = node as Record<string, unknown>;

  if (record.type === 'JSXOpeningElement') {
    out.push(record as unknown as JsxOpeningElementNode);
  }

  for (const [key, value] of Object.entries(record)) {
    if (
      key === 'loc' ||
      key === 'start' ||
      key === 'end' ||
      key === 'extra' ||
      key === 'comments' ||
      key === 'tokens'
    ) {
      continue;
    }

    if (value && typeof value === 'object') {
      collectJsxOpeningElements(value, out);
    }
  }
}

export function injectOidAttributes(
  code: string,
  id: string,
  options: OidTransformOptions = {},
): OidTransformResult | null {
  if (!shouldTransformOidFile(id, options.root) || !code.includes('<')) {
    return null;
  }

  const cleanId = normalizeSlashes(id.split('?')[0]);
  const isTsx = TS_JSX_FILE_RE.test(cleanId);
  const relativePath = toRelativeSourcePath(cleanId, options.root);

  let ast: unknown;

  try {
    ast = parse(code, {
      sourceType: 'unambiguous',
      errorRecovery: false,
      plugins: isTsx ? ['jsx', 'typescript'] : ['jsx'],
    });
  } catch {
    return null;
  }

  const openingElements: JsxOpeningElementNode[] = [];
  collectJsxOpeningElements(ast, openingElements);

  if (openingElements.length === 0) {
    return null;
  }

  const s = new MagicString(code);

  let mutated = false;

  for (const opening of openingElements) {
    if (isFragmentOpeningElement(opening) || hasOidAttribute(opening)) {
      continue;
    }

    const insertPos = opening.typeArguments?.end ?? opening.typeParameters?.end ?? opening.name.end;
    const loc = opening.loc?.start;

    if (typeof insertPos !== 'number' || !loc) {
      continue;
    }

    const oid = `${relativePath}:${loc.line}:${loc.column + 1}`;
    s.appendLeft(insertPos, ` ${ATTRIBUTE_NAME}=${JSON.stringify(oid)}`);
    mutated = true;
  }

  if (!mutated) {
    return null;
  }

  return {
    code: s.toString(),
    map: s.generateMap({
      hires: true,
      source: cleanId,
      includeContent: true,
    }),
  };
}
