import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  extractHandoff,
  parseTasks,
  sync,
  type GitHub,
  type Group,
  type Issue,
} from '../.github/scripts/plan.ts';

const PLAN = `# Tasks

## 1. Store notes
Agent: claude
Depends on: none

- [ ] 1.1 Save a note and verify the test passes

## 2. List notes
Agent: copilot
Depends on: 1

- [ ] 2.1 Return all notes and verify the test passes

## 3. Search notes
Agent: claude
Depends on: 1, 2

- [ ] 3.1 Filter notes and verify the test passes

## Workflow follow-up

- Archive the change.
`;

class FakeGitHub implements GitHub {
  issues: Issue[] = [];
  log: string[] = [];
  comments = new Map<number, string>();
  pulls = new Map<number, { url: string; body: string }[]>();

  async listTasks() {
    return structuredClone(this.issues);
  }
  async createTask(_title: string, body: string) {
    const number = this.issues.length + 11;
    this.issues.push({ number, state: 'OPEN', stateReason: null, body, labels: ['plan-task'] });
    return number;
  }
  async mergedPullRequests(issue: number) {
    return this.pulls.get(issue) ?? [];
  }
  async comment(issue: number, body: string) {
    this.log.push(`comment ${issue}`);
    this.comments.set(issue, body);
  }
  async addLabel(issue: number, label: string) {
    this.log.push(`${label} ${issue}`);
    this.issues.find((candidate) => candidate.number === issue)?.labels.push(label);
  }
  close(number: number, stateReason: string, handoff = '') {
    const issue = this.issues.find((candidate) => candidate.number === number);
    assert.ok(issue);
    issue.state = 'CLOSED';
    issue.stateReason = stateReason;
    this.pulls.set(number, [{ url: `https://example.com/pull/${number}`, body: handoff }]);
  }
}

function plan(): Map<string, Group[]> {
  const { groups, problems } = parseTasks(PLAN);
  assert.deepEqual(problems, []);
  return new Map([['notes', groups]]);
}

const run = (github: FakeGitHub, plans = plan(), max = 2) =>
  sync(plans, github, max, async () => github.log.push('settle'));

test('parses groups, agents and dependencies', () => {
  const { groups } = parseTasks(PLAN);
  assert.deepEqual(
    groups.map(({ number, agent, dependsOn, tasks }) => [number, agent, dependsOn, tasks.length]),
    [
      [1, 'claude', [], 1],
      [2, 'copilot', [1], 1],
      [3, 'claude', [1, 2], 1],
    ],
  );
});

test('reports every problem in a plan', () => {
  const { problems } = parseTasks(
    '## 1. A\nAgent: gemini\nDepends on: 2\n- [ ] 1.1 x\n## 3. B\nAgent: claude\nDepends on: first\n',
  );
  assert.equal(problems.length, 5);
  assert.match(parseTasks('# Tasks').problems.join(), /no "## 1\. Title"/);
});

test('extracts only the handoff section', () => {
  assert.equal(
    extractHandoff('Closes #1\n\n## Handoff\n- Built: x\n- Next: y\n\nImplemented by Claude. [View]'),
    '- Built: x\n- Next: y',
  );
  assert.equal(extractHandoff('## Handoff\r\n- Built: x\r\n\r\n<!-- START -->\r\n- Fixes #2'), '- Built: x');
  assert.equal(extractHandoff('No note'), undefined);
});

test('runs a plan in order and passes on handoff notes', async () => {
  const github = new FakeGitHub();

  assert.deepEqual(await run(github), []);
  assert.equal(github.issues.length, 3);
  assert.deepEqual(github.log, ['agent:claude 11']);
  assert.match(github.issues[2]?.body ?? '', /Depends on: #11, #12/);

  await run(github);
  assert.equal(github.issues.length, 3, 'a second run creates nothing');
  assert.deepEqual(github.log, ['agent:claude 11'], 'a second run starts nothing');

  github.close(11, 'COMPLETED', '## Handoff\n- Built: storage');
  await run(github);
  assert.deepEqual(github.log.slice(1), ['comment 12', 'settle', 'agent:copilot 12']);
  assert.match(github.comments.get(12) ?? '', /From #11.*\n\n- Built: storage/);

  github.close(12, 'COMPLETED');
  await run(github);
  assert.match(github.comments.get(13) ?? '', /no handoff note/);

  github.close(13, 'COMPLETED');
  assert.deepEqual(await run(github), ['notes']);
});

test('does not continue past a task that was closed as not planned', async () => {
  const github = new FakeGitHub();
  await run(github);
  github.close(11, 'NOT_PLANNED');
  assert.deepEqual(await run(github), []);
  assert.deepEqual(github.log, ['agent:claude 11']);
});

test('limits how many tasks run at once', async () => {
  const github = new FakeGitHub();
  const { groups } = parseTasks(PLAN.replace('Depends on: 1\n', 'Depends on: none\n'));
  await run(github, new Map([['notes', groups]]), 1);
  assert.deepEqual(github.log, ['agent:claude 11']);
});
