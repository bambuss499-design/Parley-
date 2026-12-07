import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const code = ts.transpileModule(fs.readFileSync(new URL('../src/windowGeometry.ts', import.meta.url), 'utf8'), {compilerOptions:{module:ts.ModuleKind.ESNext, target:ts.ScriptTarget.ES2022}}).outputText;
const { fitWindow } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
test('moving, resizing and viewport changes keep team windows usable', () => {
  assert.deepEqual(fitWindow({x:1000,y:900,width:500,height:500},{width:900,height:700}),{x:400,y:200,width:500,height:500});
  assert.deepEqual(fitWindow({x:-50,y:-20,width:20,height:20},{width:900,height:700}),{x:0,y:0,width:280,height:220});
  assert.deepEqual(fitWindow({x:20,y:30,width:500,height:500},{width:200,height:100}),{x:0,y:0,width:200,height:100});
});
