import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const data = new Map();
globalThis.localStorage = {
  getItem: key => data.has(key) ? data.get(key) : null,
  setItem: (key, value) => data.set(key, String(value)),
  removeItem: key => data.delete(key),
};
globalThis.window = { dispatchEvent: () => true };
const source = fs.readFileSync(new URL('../src/team.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const team = await import(`data:text/javascript;base64,${Buffer.from(js).toString('base64')}`);

test('default team has a coordinator, builder and reviewer with separate model slots', () => {
  data.clear();
  const config = team.defaultTeam('arena', 'coding-router-preview');
  assert.equal(config.members.length, 3);
  assert.equal(config.members[0].role, 'lead');
  assert.equal(config.members[1].role, 'builder');
  assert.equal(config.members[2].role, 'reviewer');
  assert.equal(config.startId, config.members[0].id);
  assert.equal(new Set(config.members.map(m => m.id)).size, 3);
  assert.ok(config.members.every(m => m.provider === 'arena' && m.model === 'coding-router-preview'));
});

test('team configuration round-trips and keeps per-member models', () => {
  data.clear();
  const config = team.defaultTeam('arena', 'coding-router-preview');
  config.members[1] = { ...config.members[1], provider: 'anthropic', model: 'claude-sonnet-4-5', name: 'Coder' };
  config.startId = config.members[1].id;
  team.saveTeamConfig('chat-1', config);
  const loaded = team.loadTeamConfig('chat-1', 'arena', 'coding-router-preview');
  assert.equal(loaded.members.length, 3);
  assert.equal(loaded.members[1].name, 'Coder');
  assert.equal(loaded.members[1].provider, 'anthropic');
  assert.equal(loaded.members[1].model, 'claude-sonnet-4-5');
  assert.equal(loaded.startId, config.members[1].id);
});

test('bad stored members are normalized and the roster is capped', () => {
  data.clear();
  const members = Array.from({ length: 12 }, (_, index) => ({ id: `id-${index}`, name: `Member ${index}`, role: 'not-a-role', provider: 'x', model: 'y', instructions: 'z' }));
  localStorage.setItem(team.teamConfigKey('chat-2'), JSON.stringify({ members, startId: 'missing', planLargeTasks: true, maxTurns: 99 }));
  const loaded = team.loadTeamConfig('chat-2', 'arena', 'default');
  assert.equal(loaded.members.length, team.TEAM_LIMIT);
  assert.equal(loaded.members[0].role, 'custom');
  assert.equal(loaded.startId, loaded.members[0].id);
  assert.equal(loaded.maxTurns, 10);
});

test('handoffs match roster names, ignore self and unknown names, and cap at three', () => {
  const members = [
    { id: 'lead', name: 'Lead' }, { id: 'builder', name: 'Builder' }, { id: 'review', name: 'Review' }, { id: 'research', name: 'Research' },
  ];
  const text = 'Plan:\n@Builder: make the inventory UI\n@Review: check the save format\n@Lead: do everything\n@Nobody: nope\nHANDOFF: Research - verify the API';
  const found = team.parseHandoffs(text, members, 'lead');
  assert.deepEqual(found.map(item => item.memberId), ['builder', 'review', 'research']);
  assert.equal(found[0].task, 'make the inventory UI');
  assert.equal(team.parseHandoffs('@Lead: self', members, 'lead').length, 0);
  assert.equal(team.parseHandoffs('No handoff here', members, 'builder').length, 0);
});

test('only large or project-shaped tasks take a planning pass', () => {
  assert.equal(team.needsTeamPlan('What is a closure?'), false);
  assert.equal(team.needsTeamPlan('Build a Roblox inventory system with a save format and UI'), true);
  assert.equal(team.needsTeamPlan('x'.repeat(300)), true);
  assert.equal(team.needsTeamPlan('Fix a typo'), false);
});

test('team context labels the latest agent messages with member names', () => {
  data.clear();
  const members = [{ id: 'lead', name: 'Lead' }, { id: 'builder', name: 'Builder' }];
  team.saveTeamMessages('chat-3', [
    { id: '1', memberId: 'lead', role: 'agent', content: 'Plan first' },
    { id: '2', memberId: 'builder', role: 'agent', content: 'Built the UI' },
    { id: '3', memberId: 'lead', role: 'user', content: 'not included' },
  ]);
  const context = team.teamContext('chat-3', members);
  assert.ok(context.includes('Lead: Plan first'));
  assert.ok(context.includes('Builder: Built the UI'));
  assert.ok(!context.includes('not included'));
});

test('legacy record roles are pointed at the matching roster members', () => {
  const members = [
    { id: 'm-lead', name: 'Lead', role: 'lead' },
    { id: 'm-builder', name: 'Builder', role: 'builder' },
    { id: 'm-review', name: 'Reviewer', role: 'reviewer' },
  ];
  const records = [
    { id: '1', memberId: 'lead', role: 'user', content: 'task' },
    { id: '2', memberId: 'builder', role: 'agent', content: 'built' },
    { id: '3', memberId: 'reviewer', role: 'agent', content: 'reviewed' },
    { id: '4', memberId: 'gone', role: 'agent', content: 'old member' },
  ];
  const fixed = team.reconcileTeamMessages(records, members);
  assert.deepEqual(fixed.map(item => item.memberId), ['m-lead', 'm-builder', 'm-review', 'm-lead']);
  assert.equal(fixed[1].content, 'built');
});

test('deleting a conversation clears its team config, messages and window geometry', () => {
  data.clear();
  const config = team.defaultTeam('arena', 'm');
  team.saveTeamConfig('chat-5', config);
  team.saveTeamMessages('chat-5', [{ id: '1', memberId: config.members[0].id, role: 'agent', content: 'hello' }]);
  localStorage.setItem(team.teamWindowKey('chat-5', config.members[0].id), JSON.stringify({ x: 1, y: 2, width: 300, height: 300 }));
  team.clearTeamStorage('chat-5');
  assert.equal(localStorage.getItem(team.teamConfigKey('chat-5')), null);
  assert.equal(localStorage.getItem(team.teamMessagesKey('chat-5')), null);
  assert.equal(localStorage.getItem(team.teamWindowKey('chat-5', config.members[0].id)), null);
});

test('the old builder/reviewer transcript is migrated instead of dropped', () => {
  data.clear();
  localStorage.setItem('parley.team.chat-4', JSON.stringify([
    { role: 'user', content: 'Make a game' },
    { role: 'builder', content: 'I built a thing', modelId: 'm1' },
    { role: 'reviewer', content: 'I reviewed it' },
  ]));
  const migrated = team.loadTeamMessages('chat-4');
  assert.equal(migrated.length, 3);
  assert.equal(migrated[1].memberId, 'builder');
  assert.equal(migrated[1].role, 'agent');
  assert.equal(migrated[1].modelId, 'm1');
});
