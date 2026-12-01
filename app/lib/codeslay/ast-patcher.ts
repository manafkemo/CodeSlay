import { parse } from '@babel/parser';
import MagicString from 'magic-string';
import { applyTailwindClass } from './tailwind-controls';
import type { PendingVisualEdit } from './visual-edits';

export interface ParsedOid {
  filePath: string;
  line: number;
  column: number;
}

export interface FallbackVisualEdit {
  edit: PendingVisualEdit;
  reason: string;
}

export interface AstPatchFileResult {
  filePath: string;
  code: string;
  changed: boolean;
  appliedEdits: PendingVisualEdit[];
  fallbackEdits: FallbackVisualEdit[];
}

interface AstPos {
  line: number;
  column: number;
}

interface AstNode {
  type: string;
  start?: number | null;
  end?: number | null;
  loc?: {
    start: AstPos;
    end: AstPos;
  } | null;
}

interface JsxNameNode extends AstNode {
  name?: string;
  object?: JsxNameNode;
  property?: JsxNameNode;
  namespace?: JsxNameNode;
}

interface JsxAttributeNode extends AstNode {
  name?: JsxNameNode;
  value?: AstNode | null;
}

interface JsxOpeningElementNode extends AstNode {
  type: 'JSXOpeningElement';
  name: JsxNameNode;
  selfClosing?: boolean;
  typeParameters?: AstNode | null;
  typeArguments?: AstNode | null;
  attributes: JsxAttributeNode[];
}

interface JsxElementNode extends AstNode {
  type: 'JSXElement';
  openingElement: JsxOpeningElementNode;
  closingElement?: AstNode | null;
  children: AstNode[];
}

const MAX_LINE_SHIFT = 8;
const TS_JSX_FILE_RE = /\.tsx$/i;
const SUPPORTED_JSX_FILE_RE = /\.(?:[jt]sx|m?jsx?)$/i;

export function parseOid(oid: string): ParsedOid | null {
  if (!oid) {
    return null;
  }

  const lastColon = oid.lastIndexOf(':');

  if (lastColon <= 0) {
    return null;
  }

  const secondLastColon = oid.lastIndexOf(':', lastColon - 1);

  if (secondLastColon <= 0) {
    return null;
  }

  const filePath = oid.slice(0, secondLastColon).replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');

  const line = Number(oid.slice(secondLastColon + 1, lastColon));
  const column = Number(oid.slice(lastColon + 1));

  if (!filePath || !Number.isInteger(line) || !Number.isInteger(column) || line < 1 || column < 1) {
    return null;
  }

  return { filePath, line, column };
}

function getOpeningTagName(name: JsxNameNode): string {
  if (name.type === 'JSXIdentifier') {
    return name.name ?? '';
  }

  if (name.type === 'JSXMemberExpression' && name.object && name.property) {
    return `${getOpeningTagName(name.object)}.${getOpeningTagName(name.property)}`;
  }

  if (name.type === 'JSXNamespacedName' && name.namespace && name.property) {
    return `${getOpeningTagName(name.namespace)}:${getOpeningTagName(name.property)}`;
  }

  return '';
}

function tagsMatch(astTagName: string, domTagName?: string): boolean {
  if (!domTagName) {
    return true;
  }

  return astTagName.toLowerCase() === domTagName.toLowerCase();
}

function collectJsxElements(node: unknown, out: JsxElementNode[]): void {
  if (!node || typeof node !== 'object') {
    return;
  }

  if (Array.isArray(node)) {
    for (const item of node) {
      collectJsxElements(item, out);
    }

    return;
  }

  const record = node as Record<string, unknown>;

  if (record.type === 'JSXElement') {
    out.push(record as unknown as JsxElementNode);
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
      collectJsxElements(value, out);
    }
  }
}

function findTargetJsxElement(
  elements: JsxElementNode[],
  parsedOid: ParsedOid,
  expectedTagName?: string,
): JsxElementNode | null {
  for (const el of elements) {
    const loc = el.openingElement.loc?.start;

    if (!loc) {
      continue;
    }

    if (
      loc.line === parsedOid.line &&
      loc.column + 1 === parsedOid.column &&
      tagsMatch(getOpeningTagName(el.openingElement.name), expectedTagName)
    ) {
      return el;
    }
  }

  // Fallback for shifted line numbers (bounded tolerance with unique best match)
  const candidates: Array<{ el: JsxElementNode; score: number }> = [];

  for (const el of elements) {
    const loc = el.openingElement.loc?.start;

    if (!loc) {
      continue;
    }

    if (!tagsMatch(getOpeningTagName(el.openingElement.name), expectedTagName)) {
      continue;
    }

    const lineDiff = Math.abs(loc.line - parsedOid.line);

    if (lineDiff > MAX_LINE_SHIFT) {
      continue;
    }

    const colPenalty = loc.column + 1 === parsedOid.column ? 0 : 100;
    candidates.push({ el, score: colPenalty + lineDiff });
  }

  if (candidates.length === 0) {
    return null;
  }

  candidates.sort((a, b) => a.score - b.score);

  if (candidates.length > 1 && candidates[0].score === candidates[1].score) {
    return null;
  }

  return candidates[0].el;
}

function extractStaticStringAttr(attr: JsxAttributeNode): {
  value: string;
  replaceStart: number;
  replaceEnd: number;
} | null {
  if (!attr.value) {
    return null;
  }

  if (attr.value.type === 'StringLiteral') {
    const literal = attr.value as AstNode & { value: string };

    if (typeof literal.start === 'number' && typeof literal.end === 'number') {
      return { value: literal.value, replaceStart: literal.start, replaceEnd: literal.end };
    }
  }

  if (attr.value.type === 'JSXExpressionContainer') {
    const container = attr.value as AstNode & { expression?: AstNode };
    const expr = container.expression;

    if (expr?.type === 'StringLiteral') {
      const literal = expr as AstNode & { value: string };

      if (typeof literal.start === 'number' && typeof literal.end === 'number') {
        return { value: literal.value, replaceStart: literal.start, replaceEnd: literal.end };
      }
    }

    if (expr?.type === 'TemplateLiteral') {
      const tpl = expr as AstNode & {
        expressions?: unknown[];
        quasis?: Array<{ value?: { cooked?: string | null; raw: string } }>;
      };

      if (
        (!tpl.expressions || tpl.expressions.length === 0) &&
        tpl.quasis?.length === 1 &&
        typeof tpl.start === 'number' &&
        typeof tpl.end === 'number'
      ) {
        const text = tpl.quasis[0].value?.cooked ?? tpl.quasis[0].value?.raw ?? '';
        return { value: text, replaceStart: tpl.start, replaceEnd: tpl.end };
      }
    }
  }

  return null;
}

function findAttribute(opening: JsxOpeningElementNode, names: string[]): JsxAttributeNode | undefined {
  return opening.attributes.find(
    (attr) =>
      attr.type === 'JSXAttribute' && attr.name?.type === 'JSXIdentifier' && names.includes(attr.name.name ?? ''),
  );
}

function getAttributeInsertPosition(opening: JsxOpeningElementNode): number | null {
  const pos = opening.typeArguments?.end ?? opening.typeParameters?.end ?? opening.name.end;
  return typeof pos === 'number' ? pos : null;
}

function formatJsxTextReplacement(rawChildrenCode: string, nextText: string): string {
  if (/[{}<>]/.test(nextText)) {
    return `{${JSON.stringify(nextText)}}`;
  }

  const leadingWs = /^\s*/.exec(rawChildrenCode)?.[0] ?? '';
  const trailingWs = /\s*$/.exec(rawChildrenCode)?.[0] ?? '';

  if (rawChildrenCode.includes('\n')) {
    return `${leadingWs}${nextText}${trailingWs}`;
  }

  return nextText;
}

function isStaticTextChildren(children: AstNode[]): boolean {
  if (children.length === 0) {
    return true;
  }

  if (children.length === 1 && children[0].type === 'JSXExpressionContainer') {
    const expr = (children[0] as AstNode & { expression?: AstNode }).expression;
    return expr?.type === 'StringLiteral';
  }

  return children.every((child) => child.type === 'JSXText');
}

export function patchFileAst(code: string, filePath: string, edits: PendingVisualEdit[]): AstPatchFileResult {
  const cleanPath = filePath.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');

  if (!SUPPORTED_JSX_FILE_RE.test(cleanPath)) {
    return {
      filePath: cleanPath,
      code,
      changed: false,
      appliedEdits: [],
      fallbackEdits: edits.map((edit) => ({ edit, reason: 'unsupported-file-type' })),
    };
  }

  let ast: unknown;

  try {
    ast = parse(code, {
      sourceType: 'unambiguous',
      errorRecovery: false,
      plugins: TS_JSX_FILE_RE.test(cleanPath) ? ['jsx', 'typescript'] : ['jsx'],
    });
  } catch {
    return {
      filePath: cleanPath,
      code,
      changed: false,
      appliedEdits: [],
      fallbackEdits: edits.map((edit) => ({ edit, reason: 'syntax-parse-error' })),
    };
  }

  const elements: JsxElementNode[] = [];
  collectJsxElements(ast, elements);

  const editsByOid = new Map<string, PendingVisualEdit[]>();

  for (const edit of edits) {
    const list = editsByOid.get(edit.oid) ?? [];
    list.push(edit);
    editsByOid.set(edit.oid, list);
  }

  const s = new MagicString(code);
  const appliedEdits: PendingVisualEdit[] = [];
  const fallbackEdits: FallbackVisualEdit[] = [];

  let changed = false;

  for (const [oid, oidEdits] of editsByOid) {
    const parsed = parseOid(oid);

    if (!parsed) {
      for (const edit of oidEdits) {
        fallbackEdits.push({ edit, reason: 'missing-or-invalid-oid' });
      }

      continue;
    }

    const targetElement = findTargetJsxElement(elements, parsed, oidEdits[0]?.tagName);

    if (!targetElement) {
      for (const edit of oidEdits) {
        fallbackEdits.push({ edit, reason: 'jsx-node-not-found' });
      }

      continue;
    }

    const tailwindEdits = oidEdits.filter((edit) => edit.kind === 'tailwind');
    const srcEdits = oidEdits.filter((edit) => edit.kind === 'src');
    const textEdits = oidEdits.filter((edit) => edit.kind === 'text');

    if (tailwindEdits.length > 0) {
      const hasValidCategories = tailwindEdits.every((edit) => Boolean(edit.category));
      const classAttr = findAttribute(targetElement.openingElement, ['className', 'class']);

      if (!hasValidCategories) {
        for (const edit of tailwindEdits) {
          fallbackEdits.push({ edit, reason: 'missing-tailwind-category' });
        }
      } else if (!classAttr) {
        let nextClassName = '';

        for (const edit of tailwindEdits) {
          nextClassName = applyTailwindClass(nextClassName, edit.category!, edit.tailwindClass ?? '');
        }

        const insertPos = getAttributeInsertPosition(targetElement.openingElement);

        if (insertPos !== null) {
          if (nextClassName) {
            s.appendLeft(insertPos, ` className=${JSON.stringify(nextClassName)}`);
            changed = true;
          }

          appliedEdits.push(...tailwindEdits);
        } else {
          for (const edit of tailwindEdits) {
            fallbackEdits.push({ edit, reason: 'missing-insert-position' });
          }
        }
      } else {
        const staticAttr = extractStaticStringAttr(classAttr);

        if (!staticAttr) {
          for (const edit of tailwindEdits) {
            fallbackEdits.push({ edit, reason: 'dynamic-className-expression' });
          }
        } else {
          let nextClassName = staticAttr.value;

          for (const edit of tailwindEdits) {
            nextClassName = applyTailwindClass(nextClassName, edit.category!, edit.tailwindClass ?? '');
          }

          if (nextClassName !== staticAttr.value) {
            s.overwrite(staticAttr.replaceStart, staticAttr.replaceEnd, JSON.stringify(nextClassName));
            changed = true;
          }

          appliedEdits.push(...tailwindEdits);
        }
      }
    }

    if (srcEdits.length > 0) {
      const latestSrc = srcEdits[srcEdits.length - 1];
      const srcAttr = findAttribute(targetElement.openingElement, ['src']);

      if (!srcAttr) {
        const insertPos = getAttributeInsertPosition(targetElement.openingElement);

        if (insertPos !== null) {
          s.appendLeft(insertPos, ` src=${JSON.stringify(latestSrc.after)}`);
          changed = true;
          appliedEdits.push(...srcEdits);
        } else {
          for (const edit of srcEdits) {
            fallbackEdits.push({ edit, reason: 'missing-insert-position' });
          }
        }
      } else {
        const staticSrc = extractStaticStringAttr(srcAttr);

        if (!staticSrc) {
          for (const edit of srcEdits) {
            fallbackEdits.push({ edit, reason: 'dynamic-src-expression' });
          }
        } else {
          if (latestSrc.after !== staticSrc.value) {
            s.overwrite(staticSrc.replaceStart, staticSrc.replaceEnd, JSON.stringify(latestSrc.after));
            changed = true;
          }

          appliedEdits.push(...srcEdits);
        }
      }
    }

    if (textEdits.length > 0) {
      const latestText = textEdits[textEdits.length - 1];
      const { openingElement, closingElement, children } = targetElement;

      if (
        openingElement.selfClosing ||
        !closingElement ||
        typeof openingElement.end !== 'number' ||
        typeof closingElement.start !== 'number' ||
        !isStaticTextChildren(children)
      ) {
        for (const edit of textEdits) {
          fallbackEdits.push({ edit, reason: 'non-static-text-children' });
        }
      } else {
        const rawChildren = code.slice(openingElement.end, closingElement.start);
        const replacement = formatJsxTextReplacement(rawChildren, latestText.after);

        if (replacement !== rawChildren) {
          s.overwrite(openingElement.end, closingElement.start, replacement);
          changed = true;
        }

        appliedEdits.push(...textEdits);
      }
    }
  }

  return {
    filePath: cleanPath,
    code: changed ? s.toString() : code,
    changed,
    appliedEdits,
    fallbackEdits,
  };
}
