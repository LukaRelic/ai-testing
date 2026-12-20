# Setup

Do these in order. You need admin access to the repository.

1. **Merge the platform files into `main`.** GitHub runs issue workflows only from the default branch.
2. **Install the [Claude GitHub App](https://github.com/apps/claude)** on this repository only.
3. **Add one secret** under Settings → Secrets and variables → Actions:
   - `ANTHROPIC_API_KEY`: a key from the [Claude Console](https://platform.claude.com), billed per use. Set a spending limit there.
   - `CLAUDE_CODE_OAUTH_TOKEN`: uses your Claude subscription. Create it with `claude setup-token`.
4. **Let the workflow open pull requests.** Under Settings → Actions → General, turn on "Allow GitHub Actions to create and approve pull requests".
5. **Create the label** `agent:claude` under Issues → Labels.
6. **Protect `main`.** Under Settings → Rules → Rulesets, choose "Import a ruleset" and pick `.github/rulesets/main.json`. It requires a pull request and a passing `check` job. It requires no approvals, because you can't approve a Copilot pull request that you requested yourself.

## First run

Open a small Spec issue, such as adding `GET /version`, and add the `agent:claude` label. Expect a progress comment on the issue, a `claude/` branch, a CI run, and then a pull request.

To retry, remove the label and add it again.

## Limits and safety

- Only the label starts a run, and the person adding it needs write access. Read the whole issue first: its text is sent to Claude.
- Claude sees issue comments only from the repository owner. To include others, change `include_comments_by_actor` in `claude-implement.yml`.
- Each run stops after 60 turns or 30 minutes.
- Claude can run only the npm check commands. Those commands execute code it has just written, on a runner that holds the Claude credential, so treat that credential as exposed to the run.
- A branch that changes `.github/`, `.claude/` or `CLAUDE.md` gets no pull request.
- Workflow logs are public while the repository is public.
- `npm install` isn't available to Claude. Add new dependencies yourself before labelling the issue.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Nothing runs after labelling | The workflow isn't on `main`, or the label name differs |
| "Implement the issue" fails at once | The app isn't installed, or the secret is missing or invalid |
| "Open the pull request" fails with a permissions error | Step 4 is missing |
| The issue says no pull request was opened | Claude made no changes, or changed protected files |
