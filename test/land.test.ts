import assert from 'node:assert/strict';
import test from 'node:test';
import { decide, parseReview, patchId, readStep, type Pull, type Step } from '../.github/scripts/land.ts';

const MINUTE = 60_000;
const now = 1_000 * MINUTE;
const step = (kind: Step['kind'], head = 'b', patch = 'b', minutesAgo = 5): Step => ({ kind, head, patch, at: now - minutesAgo * MINUTE });
const pull = (change: Partial<Pull> = {}): Pull => ({
  head: 'a', patch: 'a', builder: 'claude', held: false, files: ['src/app.ts'], mergeable: 'MERGEABLE',
  behind: false, check: 'pass', since: now - MINUTE, busySince: undefined, steps: [], ...change,
});
const next = (change: Partial<Pull>, autoMerge = true) => {
  const action = decide(pull(change), now, autoMerge);
  if (action.do === 'ask') return action.label;
  return 'agent' in action ? `${action.do} ${action.agent}${'reason' in action ? ` ${action.reason}` : ''}` : action.do;
};

void test('work is tested, then reviewed by the other agent, then merged', () => {
  assert.equal(next({ check: 'none' }), 'wait');
  assert.equal(next({ check: 'pending' }), 'wait');
  assert.equal(next({}), 'review copilot');
  assert.equal(next({ builder: 'copilot' }), 'review claude');
  assert.equal(next({ steps: [step('approve', 'a', 'a')] }), 'merge');
});

void test('nothing merges without passing tests and an approval of these exact changes', () => {
  const approved = [step('approve', 'a', 'a')];
  assert.equal(next({ steps: approved, check: 'none' }), 'wait');
  assert.equal(next({ steps: approved, check: 'pending' }), 'wait');
  assert.equal(next({ steps: approved, check: 'fail' }), 'fix claude tests');
  assert.equal(next({ steps: approved, mergeable: 'UNKNOWN' }), 'wait');
  assert.equal(next({ steps: approved, mergeable: 'CONFLICTING' }), 'fix claude conflict');
  assert.equal(next({ steps: [step('approve', 'a', 'old')] }), 'review copilot');
  assert.equal(next({ steps: [...approved, step('changes', 'a', 'a')] }), 'fix claude review');
});

void test('an approval survives merging the default branch', () => {
  assert.equal(next({ steps: [step('approve', 'a', 'a')], behind: true }), 'update');
  assert.equal(next({ head: 'c', steps: [step('approve', 'a', 'a')] }), 'merge');
});

void test('after two rounds of fixes a person decides', () => {
  const changes = step('changes', 'a', 'a');
  assert.equal(next({ steps: [step('fix', 'x'), changes] }), 'fix claude review');
  assert.equal(next({ steps: [step('fix', 'x'), step('fix', 'y'), changes] }), 'hold');
  assert.equal(next({ steps: [step('fix', 'x'), step('fix', 'y'), changes, step('hold', 'a', 'a')] }), 'review copilot');
  assert.equal(next({ held: true, steps: [step('approve', 'a', 'a')] }), 'wait');
});

void test('a fix that changes nothing goes to a person, once Copilot has had time', () => {
  assert.equal(next({ steps: [step('fix', 'a', 'a')] }), 'hold');
  assert.equal(next({ builder: 'copilot', steps: [step('fix', 'a', 'a', 30)] }), 'wait');
  assert.equal(next({ builder: 'copilot', steps: [step('fix', 'a', 'a', 61)] }), 'hold');
});

void test('failures are retried every hour, and not forever', () => {
  assert.equal(next({ steps: [step('error', 'a', 'a', 10)] }), 'wait');
  assert.equal(next({ steps: [step('error', 'a', 'a', 61)] }), 'review copilot');
  assert.equal(next({ steps: Array.from({ length: 6 }, () => step('error', 'a', 'a', 61)) }), 'hold');
});

void test('a person handles plans, protected files and empty results', () => {
  const approved = [step('approve', 'a', 'a')];
  assert.equal(next({ files: ['openspec/changes/notes/tasks.md'], steps: approved }), 'wait');
  for (const file of ['.github/workflows/ci.yml', '.claude/settings.json', '.mcp.json', 'CLAUDE.md', 'src/AGENTS.md', 'openspec/specs/a.md']) {
    assert.equal(next({ files: ['src/app.ts', file], steps: approved }), 'hold', file);
  }
  assert.equal(next({ files: [] }), 'hold');
});

void test('a person merges when automatic merging is off', () => {
  const steps = [step('approve', 'a', 'a')];
  assert.equal(next({ steps }, false), 'ready-to-merge');
  assert.equal(next({ steps, behind: true }, false), 'update');
  assert.equal(next({}, false), 'review copilot');
});

void test('a person is asked when the tests never start', () => {
  assert.equal(next({ builder: 'copilot', check: 'none' }), 'approve-tests');
  assert.equal(next({ builder: 'copilot', check: 'none', since: now - 5_000 }), 'wait');
  assert.equal(next({ check: 'none', since: now - 16 * MINUTE }), 'hold');
});

void test('Copilot is left alone while it works', () => {
  const working = { builder: 'copilot', files: [] } as const;
  assert.equal(next({ ...working, files: [], busySince: now - 10 * MINUTE }), 'wait');
  assert.equal(next({ ...working, files: [], busySince: now - 121 * MINUTE }), 'hold');
});

void test('moved lines are the same changes, other text is not', () => {
  const diff = (line: number, text: string) => `diff --git a/x b/x\nindex ${line}..2 100644\n@@ -${line},2 +${line},3 @@ f()\n a\n+${text}\n`;
  assert.equal(patchId(diff(1, 'b')), patchId(diff(9, 'b')));
  assert.notEqual(patchId(diff(1, 'b')), patchId(diff(1, '  b')));
});

void test('only the platform and the owner can record a step', () => {
  const body = '<!-- land: approve ab12 cd34 -->\n**Claude approved this.**';
  const at = '2026-12-20T15:00:00Z';
  assert.deepEqual(readStep({ body, at, login: 'github-actions[bot]' }, 'me'), { kind: 'approve', head: 'ab12', patch: 'cd34', at: Date.parse(at) });
  assert.equal(readStep({ body, at, login: 'me' }, 'me')?.kind, 'approve');
  assert.equal(readStep({ body, at, login: 'stranger' }, 'me'), undefined);
  assert.equal(readStep({ body: `Quoting ${body}`, at, login: 'me' }, 'me'), undefined);
});

void test('a review is found in the text around it', () => {
  const review = { verdict: 'approve', summary: 'Good {really}', problems: [] };
  assert.deepEqual(parseReview(`Here it is:\n\`\`\`json\n${JSON.stringify(review, null, 2)}\n\`\`\``), review);
  assert.equal(parseReview(JSON.stringify({ ...review, problems: ['src/a.ts:1 breaks'] })).verdict, 'changes');
  assert.throws(() => parseReview('I approve this.'));
  assert.throws(() => parseReview('{"verdict":"maybe","summary":"","problems":[]}'));
});
