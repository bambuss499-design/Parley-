import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const source = fs.readFileSync(new URL('../src/autopilot.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
const { validAutopilotLimits, autopilotStopReason, autopilotTurnDue, DEFAULT_AUTOPILOT_LIMITS: limits } = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);
test('hard caps are editable downward but cannot be raised or bypassed', () => {
  assert.ok(validAutopilotLimits(limits));
  for (const invalid of [{...limits,maxTurns:41}, {...limits,maxMinutes:121}, {...limits,maxErrors:4}, {...limits,maxErrors:0}, {...limits,maxTurns:1.5}]) assert.equal(validAutopilotLimits(invalid), false);
  const run = {startedAt:1000, turns:0, errors:0, limits};
  assert.equal(autopilotStopReason(run, 1001), null);
  assert.equal(autopilotStopReason({...run,turns:40}, 1001), 'Turn limit reached');
  assert.equal(autopilotStopReason({...run,errors:3}, 1001), 'Error limit reached');
  assert.equal(autopilotStopReason(run, 1000 + 120*60_000), 'Time limit reached');
  assert.equal(autopilotStopReason(run, 999), 'Time limit reached');
});

test('automatic turns are at least one minute apart', () => {
  assert.equal(autopilotTurnDue(1000, 60999), false);
  assert.equal(autopilotTurnDue(1000, 61000), true);
  assert.equal(autopilotTurnDue(1000, 999), false);
});
