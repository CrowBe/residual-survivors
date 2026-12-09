import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const ALLOWED = new Set(['0', '1', '-1', '2']);

function sourceFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...sourceFiles(path));
    else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) found.push(path);
  }
  return found;
}

function numericLiterals(file: string): string[] {
  const source = readFileSync(file, 'utf8');
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isPrefixUnaryExpression(node) &&
      node.operator === ts.SyntaxKind.MinusToken &&
      ts.isNumericLiteral(node.operand)
    ) {
      found.push(`-${node.operand.getText(parsed)}`);
      return;
    }
    if (ts.isNumericLiteral(node)) found.push(node.getText(parsed));
    ts.forEachChild(node, visit);
  };
  visit(parsed);
  return found.filter((token) => !ALLOWED.has(token));
}

describe('render tunables', () => {
  it('keeps numeric literals under src/render to 0, 1, -1 and 2', () => {
    const files = sourceFiles('src/render');
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const found = numericLiterals(file);
      expect(found, `${file} has tunable literals ${found.join(', ')}`).toEqual([]);
    }
  });

  it('sees an exponent and a template literal that a comment strip would miss', () => {
    const sample = 'const hidden = `scale ${1e2}`;\nconst hex = 0x10;\n';
    const file = join('src/render', '__probe__.ts');
    const parsed = ts.createSourceFile(file, sample, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const found: string[] = [];
    const visit = (node: ts.Node): void => {
      if (ts.isNumericLiteral(node)) found.push(node.getText(parsed));
      ts.forEachChild(node, visit);
    };
    visit(parsed);
    expect(found).toContain('1e2');
    expect(found).toContain('0x10');
  });
});
