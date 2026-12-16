import ts from 'typescript';
import type { Plugin } from 'vite';
import { english } from '../src/i18n/messages';

const visibleAttributes = new Set(['title', 'placeholder', 'label', 'subtitle', 'description', 'aria-label', 'tooltip', 'hint', 'children']);
const known = (text: string) => Object.hasOwn(english, text.replace(/\s+/g, ' ').trim());

/** Localize only literal presentation text. Dynamic user content and financial modules are untouched. */
export function localizeSource(source: string, filename: string): string {
  const ast = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const changes: { start: number; end: number; text: string }[] = [];
  let used = false;
  const replace = (node: ts.Node, text: string) => { changes.push({ start: node.getStart(ast), end: node.end, text }); used = true; };
  const inFunction = (node: ts.Node): boolean => {
    let current: ts.Node | undefined = node.parent;
    while (current) { if (ts.isFunctionLike(current)) return true; current = current.parent; }
    return false;
  };
  const visit = (node: ts.Node) => {
    if (ts.isFunctionDeclaration(node) && node.name && /^[A-Z]/.test(node.name.text) && node.body) {
      changes.push({ start: node.body.getStart(ast) + 1, end: node.body.getStart(ast) + 1, text: '\n  __useInterfaceLanguage();\n' });
      used = true;
    }
    if (ts.isJsxText(node) && known(node.text)) {
      // Match JSX's newline whitespace rules while preserving intentional inline spaces.
      const value = /[\r\n]/.test(node.text) ? node.text.replace(/\s+/g, ' ').trim() : node.text;
      changes.push({ start: node.pos, end: node.end, text: `{__interfaceText(${JSON.stringify(value)})}` });
      used = true; return;
    }
    if (ts.isElementAccessExpression(node) && ts.isIdentifier(node.expression) && /_LABELS?$/.test(node.expression.text)) {
      replace(node, `__interfaceText(${node.getText(ast)})`); return;
    }
    if (ts.isCallExpression(node) && node.expression.getText(ast) === 'Object.entries' && node.arguments[0] && ts.isIdentifier(node.arguments[0]) && node.arguments[0].text.endsWith('_LABELS')) {
      replace(node, `Object.entries(__interfaceLabels(${node.arguments[0].getText(ast)}))`); return;
    }
    if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && known(node.text) && inFunction(node)) {
      const parent = node.parent;
      if (ts.isJsxAttribute(parent)) {
        if (visibleAttributes.has(parent.name.getText(ast))) replace(node, `{__interfaceText(${JSON.stringify(node.text)})}`);
      } else if (!(ts.isPropertyAssignment(parent) && parent.name === node) && !ts.isLiteralTypeNode(parent)) {
        replace(node, `__interfaceText(${JSON.stringify(node.text)})`);
      }
      return;
    }
    if (ts.isTemplateExpression(node) && inFunction(node)) {
      const parts = [node.head.text, ...node.templateSpans.map((span) => span.literal.text)];
      if (parts.some(known)) {
        const out = [known(node.head.text) ? `__interfaceText(${JSON.stringify(node.head.text)})` : JSON.stringify(node.head.text)];
        for (const span of node.templateSpans) {
          out.push(`(${span.expression.getText(ast)})`);
          out.push(known(span.literal.text) ? `__interfaceText(${JSON.stringify(span.literal.text)})` : JSON.stringify(span.literal.text));
        }
        replace(node, `(${out.join(' + ')})`); return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
  if (!used) return source;
  changes.sort((a, b) => b.start - a.start);
  let result = source;
  for (const change of changes) result = result.slice(0, change.start) + change.text + result.slice(change.end);
  return 'import { translate as __interfaceText, localizedLabels as __interfaceLabels } from "@/i18n/language";\nimport { useLanguage as __useInterfaceLanguage } from "@/i18n/provider";\n' + result;
}

export function interfaceLocalization(): Plugin {
  return {
    name: 'finance-interface-localization',
    enforce: 'pre',
    transform(source, id) {
      const filename = id.split('?')[0];
      if (!filename || !/\/src\/(?:routes\/|components\/finance\/|components\/app-sidebar\.tsx)/.test(filename) || !filename.endsWith('.tsx')) return undefined;
      return { code: localizeSource(source, filename), map: null };
    },
  };
}
