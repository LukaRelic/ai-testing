#!/usr/bin/env bash
# Opens a pull request for an agent's branch, unless the branch is empty or
# changes files that only people may change.
set -euo pipefail

: "${BASE:?}" "${ISSUE_NUMBER:?}" "${ISSUE_TITLE:?}" "${RUN_URL:?}"
BRANCH="${BRANCH:-}"

stop() {
  echo "::error::$1"
  gh issue comment "$ISSUE_NUMBER" --body "No pull request was opened: $1 [View the run]($RUN_URL)."
  exit 1
}

case "$BRANCH" in
  claude/*) ;;
  *) stop "the agent did not produce a branch." ;;
esac

git fetch --quiet origin "refs/heads/$BRANCH:refs/remotes/origin/$BRANCH" ||
  stop "the agent did not push any changes."

range="origin/$BASE...origin/$BRANCH"
if git diff --quiet "$range"; then
  stop "the agent's branch has no changes."
fi

# --no-renames lists both sides of a move, so moving a file out counts too.
protected="$(git diff --name-only --no-renames "$range" -- .github .claude CLAUDE.md openspec)"
if [ -n "$protected" ]; then
  echo "$protected"
  stop "branch \`$BRANCH\` changes protected files (\`.github/\`, \`.claude/\`, \`openspec/\` or \`CLAUDE.md\`)."
fi

# CLAUDE.md asks for the handoff note in the body of the last commit message.
handoff="$(git log -1 --format=%b "origin/$BRANCH" | sed '/^Co-authored-by:/Id')"

gh pr create --base "$BASE" --head "$BRANCH" --title "$ISSUE_TITLE" --body "Closes #$ISSUE_NUMBER

$handoff

Implemented by Claude. [View the run]($RUN_URL)."
