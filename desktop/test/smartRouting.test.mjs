import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const load = (file) => ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { decideRoute, routedFromScore, capabilityFor, classifierPrompt, EMPTY_ROUTING } = await import(`data:text/javascript;base64,${Buffer.from(load('../src/smartRouting.ts')).toString('base64')}`);

const config = {
  enabled: true,
  tiers: {
    cheap: { provider: 'openai', model: 'gpt-4o-mini' },
    standard: { provider: 'openai', model: 'gpt-4.1' },
    strong: { provider: 'anthropic', model: 'claude-sonnet-4-5' },
  },
};
const base = { hasImages: false, devTeam: false };
const manual = { manualOverride: false };

test('routing does nothing when disabled or incomplete', () => {
  assert.equal(decideRoute({ ...config, enabled: false }, { ...base, message: 'hi' }, manual), null);
  assert.equal(decideRoute({ ...EMPTY_ROUTING, enabled: true }, { ...base, message: 'hi' }, manual), null);
});

test('short simple messages use the cheap tier', () => {
  const decision = decideRoute(config, { ...base, message: 'rename this variable' }, manual);
  assert.equal(decision.tier, 'cheap');
  assert.match(decision.reason, /Cheap/);
});

test('code, debugging, security and long tasks use the strong tier', () => {
  for (const message of ['fix this race condition in the compiler', '```ts\nlet x = 1\n```', 'Review the security of this auth flow', 'x'.repeat(1300)]) {
    assert.equal(decideRoute(config, { ...base, message }, manual).tier, 'strong', message.slice(0, 30));
  }
});

test('ordinary medium requests use standard and can request the classifier', () => {
  const message = 'Please summarise the main differences between two approaches and recommend one of them for a small personal project, including the trade-offs, rough cost, and what you would choose if reliability mattered most.';
  const decision = decideRoute(config, { ...base, message }, manual);
  assert.equal(decision.tier, 'standard');
  assert.equal(decision.needsClassifier, true);
});

test('images are routed to the vision-capable strong tier', () => {
  const decision = decideRoute(config, { ...base, message: 'what is this?', hasImages: true }, manual);
  assert.equal(decision.tier, 'strong');
  assert.equal(capabilityFor(decision.target.model).vision, true);
  assert.match(decision.reason, /vision/);
});

test('manual model choice always wins and local-only chats are never routed', () => {
  assert.equal(decideRoute(config, { ...base, message: 'hi' }, { manualOverride: true }), null);
  assert.equal(decideRoute(config, { ...base, message: 'hi', localOnly: true }, manual), null);
});

test('a routed chat sticks to its previous target', () => {
  const sticky = { provider: 'openai', model: 'gpt-4.1' };
  const decision = decideRoute(config, { ...base, message: 'hi' }, { ...manual, sticky });
  assert.deepEqual(decision.target, sticky);
  assert.match(decision.reason, /already routed/);
});

test('classifier payload contains only the new message', () => {
  const prompt = classifierPrompt('Only this request');
  assert.ok(prompt.includes('Only this request'));
  assert.ok(!prompt.includes('personality'));
});

test('unknown models are marked unknown instead of assumed capable', () => {
  assert.equal(capabilityFor('totally-new-model-xyz').known, true);
  assert.equal(capabilityFor('totally-new-model-xyz').vision, false);
});


test('a difficulty score maps to the configured tier and keeps the target', () => {
  const config = {
    enabled: true,
    tiers: {
      cheap: { provider: 'groq', model: 'small' },
      standard: { provider: 'openai', model: 'medium' },
      strong: { provider: 'anthropic', model: 'large' },
    },
  };
  assert.equal(routedFromScore(config, 1).target.model, 'small');
  assert.equal(routedFromScore(config, 2).target.model, 'small');
  assert.equal(routedFromScore(config, 3).target.model, 'medium');
  assert.equal(routedFromScore(config, 4).target.model, 'large');
  assert.equal(routedFromScore(config, 5).target.model, 'large');
  assert.equal(routedFromScore(config, 0), null);
  assert.equal(routedFromScore(config, 6), null);
  assert.equal(routedFromScore(config, Number.NaN), null);
});
