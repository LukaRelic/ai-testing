#!/usr/bin/env bash
# Assigns an issue to Copilot's cloud agent and checks that it was accepted.
set -euo pipefail

: "${GH_REPO:?}" "${BASE:?}" "${ISSUE_NUMBER:?}" "${RUN_URL:?}"

stop() {
  echo "::error::$1"
  gh issue comment "$ISSUE_NUMBER" --body "Copilot was not assigned: $1 [View the run]($RUN_URL)."
  exit 1
}

[ -n "${COPILOT_ASSIGN_TOKEN:-}" ] || stop "the \`COPILOT_ASSIGN_TOKEN\` secret is missing."

# Copilot skipped the handoff note when only CLAUDE.md and its persona asked for it.
instructions='The pull request description must end with a "## Handoff" section that has three bullets: Built, Decisions and Next, as CLAUDE.md describes. Later agents rely on it. Before you finish, check that it is there.'

request="$(jq -n --arg repo "$GH_REPO" --arg base "$BASE" --arg agent "${CUSTOM_AGENT:-}" --arg instructions "$instructions" '{
  assignees: ["copilot-swe-agent[bot]"],
  agent_assignment: {
    target_repo: $repo,
    base_branch: $base,
    custom_instructions: $instructions,
    custom_agent: $agent,
    model: ""
  }
}')"

response="$(GH_TOKEN="$COPILOT_ASSIGN_TOKEN" gh api --method POST \
  "/repos/$GH_REPO/issues/$ISSUE_NUMBER/assignees" --input - <<<"$request")" ||
  stop "GitHub rejected the request. Check that the token is valid and has the permissions in the setup guide."

# GitHub ignores assignees that the token's owner cannot assign, without an error.
jq -e 'any(.assignees[]?; .login | test("copilot"; "i"))' <<<"$response" >/dev/null ||
  stop "GitHub ignored the request. Check that Copilot's cloud agent is enabled for this repository."

echo "Assigned issue $ISSUE_NUMBER to Copilot."
