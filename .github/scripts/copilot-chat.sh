#!/usr/bin/env bash
# Answers the latest message in a chat issue with Copilot CLI, read-only.
set -euo pipefail

: "${GH_REPO:?}" "${OWNER:?}" "${ISSUE_NUMBER:?}" "${RUN_URL:?}"

reply() {
  printf '**Copilot**\n\n%s\n' "$1" | gh issue comment "$ISSUE_NUMBER" --body-file -
}

stop() {
  echo "::error::$1"
  reply "I couldn't answer: $1 [View the run]($RUN_URL)."
  exit 1
}

[ -n "${COPILOT_TOKEN:-}" ] || stop "the \`COPILOT_ASSIGN_TOKEN\` secret is missing."

# Anyone can comment on a public issue, so only the owner and the agents count.
transcript="$(gh api --paginate "/repos/$GH_REPO/issues/$ISSUE_NUMBER/comments?per_page=100" |
  jq -rs --arg owner "$OWNER" '
    add | map(select(.user.login == $owner or .user.login == "claude[bot]" or .user.login == "github-actions[bot]"))
    | map((if .user.login == $owner then "OWNER" elif .user.login == "claude[bot]" then "CLAUDE" else "COPILOT (you)" end)
      + ":\n" + .body) | join("\n\n---\n\n")')"

# Keep the newest part of a very long conversation.
if [ "${#transcript}" -gt 60000 ]; then transcript="${transcript: -60000}"; fi

prompt="You are GitHub Copilot in a conversation with a repository's owner and Claude, another coding agent. The repository is in the current directory. Answer the owner's latest message.

- Reply with the answer only, in plain conversational language.
- Read the code or the plans in openspec/ when the answer depends on them.
- Build on what Claude said or disagree with it, and say why.
- You cannot change files here. If the owner wants something built, describe the task clearly enough to hand over, and say they can turn it into a task.
- Number any questions and letter their options, so the owner can answer \"1a 2b\".

The conversation so far, oldest first:

$transcript"

# Only tools that read files are available, so Copilot can't run commands or reach the token.
answer="$(env -u GH_TOKEN COPILOT_GITHUB_TOKEN="$COPILOT_TOKEN" copilot --prompt "$prompt" --silent \
  --no-ask-user --disable-builtin-mcps --available-tools='view,grep,glob' --allow-tool='read')" ||
  stop "Copilot CLI failed. Check that the token has the \"Copilot Requests\" permission."
[ -n "$answer" ] || stop "Copilot returned an empty answer."
reply "$answer"
