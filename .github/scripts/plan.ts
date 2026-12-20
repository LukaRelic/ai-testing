// Turns approved OpenSpec plans into issues and hands them to agents in order.
//
//   node plan.ts check <change>     report problems in a plan's tasks.md
//   node plan.ts summary <change>   print its task groups as a Markdown table
//   node plan.ts sync               create issues and start the ones that are ready
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const CHANGES_DIR = 'openspec/changes';
const AGENTS = ['claude', 'copilot'];
const MAX_GROUPS = 10;
export const TASK_LABEL = 'plan-task';

export interface Group {
  number: number;
  title: string;
  agent: string;
  dependsOn: number[];
  tasks: string[];
}

export interface Issue {
  number: number;
  state: 'OPEN' | 'CLOSED';
  stateReason: string | null;
  body: string;
  labels: string[];
}

export interface GitHub {
  listTasks(): Promise<Issue[]>;
  createTask(title: string, body: string): Promise<number>;
  /** Bodies of the merged pull requests that closed an issue. */
  mergedPullRequests(issue: number): Promise<{ url: string; body: string }[]>;
  comment(issue: number, body: string): Promise<void>;
  addLabel(issue: number, label: string): Promise<void>;
}

/** Reads the task groups from a tasks.md and lists everything wrong with them. */
export function parseTasks(markdown: string): { groups: Group[]; problems: string[] } {
  const groups: Group[] = [];
  const problems: string[] = [];
  let current: Group | undefined;

  for (const line of markdown.split(/\r?\n/)) {
    const heading = /^##\s+(?:(\d+)\.\s+)?(.+?)\s*$/.exec(line);
    if (heading) {
      current = undefined;
      if (heading[1]) {
        current = {
          number: Number(heading[1]),
          title: heading[2] ?? '',
          agent: '',
          dependsOn: [],
          tasks: [],
        };
        groups.push(current);
      }
      continue;
    }
    if (!current) continue;

    const agent = /^Agent:\s*(.*?)\s*$/i.exec(line);
    const depends = /^Depends on:\s*(.*?)\s*$/i.exec(line);
    const task = /^\s*- \[[ xX]?\]\s+(.+?)\s*$/.exec(line);
    if (agent) {
      current.agent = (agent[1] ?? '').toLowerCase();
    } else if (depends) {
      const value = depends[1] ?? '';
      if (/^\d+(\s*,\s*\d+)*$/.test(value)) {
        current.dependsOn = value.split(',').map(Number);
      } else if (value.toLowerCase() !== 'none') {
        problems.push(
          `Group ${current.number}: "Depends on" must be "none" or group numbers such as "1, 2", not "${value}".`,
        );
      }
    } else if (task) {
      current.tasks.push(task[1] ?? '');
    }
  }

  if (groups.length === 0) problems.push('There are no "## 1. Title" task groups.');
  if (groups.length > MAX_GROUPS) {
    problems.push(`There are ${groups.length} task groups. The limit is ${MAX_GROUPS}.`);
  }
  groups.forEach((group, index) => {
    const name = `Group ${group.number}`;
    if (group.number !== index + 1) {
      problems.push(`${name}: expected number ${index + 1}. Number the groups 1, 2, 3 in order.`);
    }
    if (!AGENTS.includes(group.agent)) {
      problems.push(`${name}: add an "Agent: claude" or "Agent: copilot" line.`);
    }
    if (group.tasks.length === 0) problems.push(`${name}: has no "- [ ]" tasks.`);
    // Only earlier groups are allowed, which also rules out circular dependencies.
    for (const dependency of group.dependsOn) {
      if (dependency < 1 || dependency >= group.number) {
        problems.push(`${name}: can only depend on earlier groups, not ${dependency}.`);
      }
    }
  });
  return { groups, problems };
}

/** Returns the text of a "## Handoff" section, or undefined if there is none. */
export function extractHandoff(body: string): string | undefined {
  const lines = body.split(/\r?\n/);
  const start = lines.findIndex((line) => /^##\s+Handoff\s*$/i.test(line));
  if (start === -1) return undefined;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^(##?\s|<!--|Implemented by Claude\.)/.test(line));
  return (end === -1 ? rest : rest.slice(0, end)).join('\n').trim() || undefined;
}

function marker(change: string, group: number): string {
  return `<!-- plan-task: ${change}/${group} -->`;
}

function issueBody(
  change: string,
  group: Group,
  total: number,
  issueNumbers: Map<number, number>,
): string {
  const dependencies = group.dependsOn.map((n) => `#${issueNumbers.get(n)}`).join(', ');
  return [
    `Part ${group.number} of ${total} of the plan \`${change}\`.`,
    `Before you start, read \`proposal.md\`, \`design.md\` and everything under \`specs/\` in \`${CHANGES_DIR}/${change}/\`.`,
    `## Acceptance criteria\n\n${group.tasks.map((task) => `- [ ] ${task}`).join('\n')}`,
    '## Out of scope\n\nThe other parts of this plan. Other agents build them.',
    `Depends on: ${dependencies || 'nothing'}`,
    marker(change, group.number),
  ].join('\n\n');
}

/**
 * Brings the issues in line with the plans. It is safe to run at any time:
 * existing issues are found by their marker and never created twice.
 * Returns the changes whose tasks are all finished.
 */
export async function sync(
  plans: Map<string, Group[]>,
  github: GitHub,
  maxActive: number,
  settle: () => Promise<unknown> = () => sleep(2000),
): Promise<string[]> {
  const issues = await github.listTasks();
  const started = (issue: Issue) => issue.labels.some((label) => label.startsWith('agent:'));
  let active = issues.filter((issue) => issue.state === 'OPEN' && started(issue)).length;
  const finished: string[] = [];

  for (const [change, groups] of plans) {
    const byGroup = new Map<number, Issue>();
    const numbers = new Map<number, number>();
    for (const group of groups) {
      let issue = issues.find((candidate) => candidate.body.includes(marker(change, group.number)));
      if (!issue) {
        const body = issueBody(change, group, groups.length, numbers);
        const number = await github.createTask(group.title, body);
        console.log(`Created issue ${number} for ${change}/${group.number}`);
        issue = { number, state: 'OPEN', stateReason: null, body, labels: [TASK_LABEL] };
      }
      byGroup.set(group.number, issue);
      numbers.set(group.number, issue.number);
    }

    const done = (number: number) => {
      const issue = byGroup.get(number);
      return issue?.state === 'CLOSED' && issue.stateReason === 'COMPLETED';
    };
    if (groups.every((group) => done(group.number))) {
      finished.push(change);
      continue;
    }

    for (const group of groups) {
      const issue = byGroup.get(group.number);
      if (!issue || issue.state !== 'OPEN' || started(issue)) continue;
      if (!group.dependsOn.every(done)) continue;
      if (active >= maxActive) {
        console.log(`Issue ${issue.number} is ready, but ${active} tasks are already running`);
        continue;
      }

      const notes: string[] = [];
      for (const dependency of group.dependsOn) {
        const number = numbers.get(dependency) ?? 0;
        for (const pull of await github.mergedPullRequests(number)) {
          const note = extractHandoff(pull.body) ?? 'This pull request has no handoff note. Read its changes.';
          notes.push(`### From #${number}, built in ${pull.url}\n\n${note}`);
        }
      }
      if (notes.length > 0) {
        await github.comment(
          issue.number,
          `## Handoff notes from earlier tasks\n\nThese describe finished work. They don't change this issue's acceptance criteria.\n\n${notes.join('\n\n')}`,
        );
        // Claude ignores comments from the same second as the label or later.
        await settle();
      }
      await github.addLabel(issue.number, `agent:${group.agent}`);
      active += 1;
      console.log(`Started issue ${issue.number} with ${group.agent}`);
    }
  }
  return finished;
}

/** Runs gh with the workflow's token, or as the user when the event must start a workflow. */
function gh(args: string[], options: { asUser?: boolean; input?: string } = {}): string {
  const env = { ...process.env };
  if (options.asUser) env.GH_TOKEN = process.env.USER_TOKEN;
  return execFileSync('gh', args, { env, encoding: 'utf8', input: options.input ?? '' }).trim();
}

const liveGitHub: GitHub = {
  async listTasks() {
    const json = gh([
      'issue', 'list', '--label', TASK_LABEL, '--state', 'all', '--limit', '1000',
      '--json', 'number,state,stateReason,body,labels',
    ]);
    const found = JSON.parse(json) as (Omit<Issue, 'labels'> & { labels: { name: string }[] })[];
    return found.map((issue) => ({ ...issue, labels: issue.labels.map((label) => label.name) }));
  },
  async createTask(title, body) {
    const url = gh(
      ['issue', 'create', '--title', title, '--label', TASK_LABEL, '--body-file', '-'],
      { input: body },
    );
    return Number(url.split('/').pop());
  },
  async mergedPullRequests(issue) {
    const [owner = '', name = ''] = (process.env.GH_REPO ?? '').split('/');
    const query = `query($owner: String!, $name: String!, $issue: Int!) {
      repository(owner: $owner, name: $name) { issue(number: $issue) {
        closedByPullRequestsReferences(first: 10, includeClosedPrs: true) {
          nodes { url body merged } } } } }`;
    const json = gh([
      'api', 'graphql', '-f', `query=${query}`, '-f', `owner=${owner}`, '-f', `name=${name}`,
      '-F', `issue=${issue}`, '--jq',
      '.data.repository.issue.closedByPullRequestsReferences.nodes | map(select(.merged))',
    ]);
    return JSON.parse(json) as { url: string; body: string }[];
  },
  async comment(issue, body) {
    gh(['issue', 'comment', String(issue), '--body-file', '-'], { asUser: true, input: body });
  },
  async addLabel(issue, label) {
    gh(['issue', 'edit', String(issue), '--add-label', label], { asUser: true });
  },
};

function readGroups(change: string): Group[] {
  const file = `${CHANGES_DIR}/${change}/tasks.md`;
  const problems = /^[a-z0-9]+(-[a-z0-9]+)*$/.test(change) ? [] : ['Use a kebab-case change name.'];
  if (!existsSync(file)) throw new Error(`${file} does not exist.`);
  const parsed = parseTasks(readFileSync(file, 'utf8'));
  problems.push(...parsed.problems);
  if (problems.length > 0) throw new Error(`${file}:\n- ${problems.join('\n- ')}`);
  return parsed.groups;
}

async function main([command, change = '']: string[]): Promise<void> {
  if (command === 'check') {
    console.log(`OK: ${readGroups(change).length} task groups`);
  } else if (command === 'summary') {
    const rows = readGroups(change).map(
      (group) =>
        `| ${group.number} | ${group.title.replaceAll('|', '\\|')} | ${group.agent} | ${group.dependsOn.join(', ') || 'none'} |`,
    );
    console.log(['| Part | Task | Agent | Depends on |', '|---|---|---|---|', ...rows].join('\n'));
  } else if (command === 'sync') {
    if (!process.env.USER_TOKEN) throw new Error('The COPILOT_ASSIGN_TOKEN secret is missing.');
    const changes = existsSync(CHANGES_DIR)
      ? readdirSync(CHANGES_DIR, { withFileTypes: true })
          .filter((entry) => entry.isDirectory() && entry.name !== 'archive')
          .map((entry) => entry.name)
          .filter((name) => existsSync(`${CHANGES_DIR}/${name}/tasks.md`))
          .sort()
      : [];
    const plans = new Map(changes.map((name) => [name, readGroups(name)]));
    const finished = await sync(plans, liveGitHub, Number(process.env.MAX_ACTIVE ?? 2));
    console.log(`Finished plans: ${finished.join(' ') || 'none'}`);
    if (process.env.GITHUB_OUTPUT) {
      appendFileSync(process.env.GITHUB_OUTPUT, `finished=${finished.join(' ')}\n`);
    }
  } else {
    throw new Error('Usage: node plan.ts check <change> | summary <change> | sync');
  }
}

if (import.meta.main) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
