import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const source = fs.readFileSync(new URL('../src/brand.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const brand = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
test('the Claude theme rebrands the visible product and every other theme stays Parley', () => {
  assert.equal(brand.brandForTheme('claude'), 'Claude');
  assert.equal(brand.isClaudeTheme('claude'), true);
  for (const theme of ['light', 'dark', 'system', undefined]) {
    assert.equal(brand.brandForTheme(theme), 'Parley');
    assert.equal(brand.isClaudeTheme(theme), false);
  }
});
