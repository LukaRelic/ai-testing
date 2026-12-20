# Setup

Do these in order. You need admin access to the repository.

1. **Merge the platform files into `main`.** GitHub runs issue workflows only from the default branch.
2. **Install the [Claude GitHub App](https://github.com/apps/claude)** on this repository only.
3. **Add one secret** under Settings → Secrets and variables → Actions:
   - `ANTHROPIC_API_KEY`: a key from the [Claude Console](https://platform.claude.com), billed per use. Set a spending limit there.
   - `CLAUDE_CODE_OAUTH_TOKEN`: uses your Claude subscription. Create it with `claude setup-token`.
4. **Let the workflow open pull requests.** Under Settings → Actions → General, turn on "Allow GitHub Actions to create and approve pull requests".
5. **Create the labels** `agent:plan`, `agent:claude`, `agent:copilot`, `plan-task` and `chat` under Issues → Labels.
6. **Protect `main`.** Under Settings → Rules → Rulesets, choose "Import a ruleset" and pick `.github/rulesets/main.json`. It requires a pull request and a passing `check` job. It requires no approvals, because you can't approve a Copilot pull request that you requested yourself.

## Add Copilot

1. **Turn on Copilot's cloud agent** for the repository in your [Copilot settings](https://github.com/settings/copilot). It needs a paid Copilot plan.
2. **Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new).** GitHub accepts only a user's token for assigning Copilot.
   - Repository access: "Only select repositories", then this repository.
   - Repository permissions: read and write for Actions, Contents, Issues and Pull requests. Metadata stays read-only.
   - Account permissions: read-only for Copilot Requests. Copilot needs it to answer in chats.
   - Expiry: 90 days or less. Copilot runs stop when it expires.
3. **Save it as the secret** `COPILOT_ASSIGN_TOKEN`. The planner also needs it, to start tasks and to archive finished plans.

Copilot opens a draft pull request. By default, GitHub tests Copilot's work only after a person clicks **Approve and run workflows** on it, so nothing merges unattended until you do one of these:

- Keep the approval, and click the button for each of Copilot's pull requests and fixes. Those that wait for it have the `approve-tests` label.
- Turn off "Require approval for workflow runs" in the repository's settings, under Copilot → Cloud agent. Copilot's work is then tested at once. The risk is that a workflow file changed by Copilot would run, with access to the repository's secrets, before anyone has looked at it. The review loop refuses to merge such a change, but can't stop it from running.

## First run

Open a small Spec issue, such as adding `GET /version`, and add the `agent:claude` or `agent:copilot` label. For Claude, expect a progress comment on the issue, a `claude/` branch, a CI run, and then a pull request, a review by the other agent and a merge.

To retry, remove the label and add it again.

## Limits and safety

- Only the label starts a run, and the person adding it needs write access. Read the whole issue first: its text is sent to Claude.
- Claude sees issue comments only from the repository owner. To include others, change `include_comments_by_actor` in `claude-implement.yml`. If Claude asks a question, answer in a comment, then remove the label and add it again.
- **Agents' work reaches `main` without you.** It needs passing tests and the other agent's approval of exactly those changes. Work that touches `.github/`, `.claude/`, `openspec/` or an agent instruction file always waits for you. Reviews catch many mistakes, not all, so try the application before you rely on it.
- To merge everything yourself, set `auto-merge: false` for the `review` job in `agent-review.yml`. Work that passes then gets the `ready-to-merge` label.
- To stop one pull request from merging, add the `needs-you` label to it. To stop all of them, disable the "Agent review" workflow under Actions.
- The loop retries a failed agent about every hour, so work continues after a usage limit resets.
- Each run stops after 60 turns or 30 minutes.
- Claude can run only the npm check commands. Those commands execute code it has just written, on a runner that holds the Claude credential, so treat that credential as exposed to the run.
- A Claude branch that changes `.github/`, `.claude/`, `openspec/` or `CLAUDE.md` gets no pull request. A plan may change only its own folder.
- Merging a plan starts agents, which uses your Claude and Copilot plans. At most two tasks run at once. Change `max-active` in `router.yml` to adjust that.
- Workflow logs are public while the repository is public.
- `npm install` isn't available to Claude. Add new dependencies yourself before labelling the issue.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Nothing runs after labelling | The workflow isn't on `main`, or the label name differs |
| "Implement the issue" fails at once | The app isn't installed, or the secret is missing or invalid |
| "Open the pull request" fails with a permissions error | Step 4 is missing |
| The issue says no pull request was opened | Claude made no changes, or changed protected files |
| A plan's next task doesn't start | Two tasks are still open, or an earlier one was closed without being completed. Reopen it and close it as completed, or add the agent's label to the next task yourself |
| Tasks weren't created after merging a plan | Look at the latest "Agent router" run. After fixing the cause, start it again with "Run workflow" |
| A finished pull request isn't reviewed or merged | The loop runs after tests and agents finish, and otherwise about every 10 minutes while a task is open, for up to 5.5 hours. After that, start "Agent review" by hand on the Actions page. Copilot's tests may be waiting for your approval. The log of the latest "Agent review" run says what each pull request is waiting for |
| "Copilot was not assigned" on the issue | The token is missing, expired or lacks a permission, or the cloud agent is off |
