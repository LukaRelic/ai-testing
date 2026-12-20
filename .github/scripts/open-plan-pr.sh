#!/usr/bin/env bash
# Checks a plan that an agent pushed and opens a pull request for it.
set -euo pipefail

: "${BASE:?}" "${ISSUE_NUMBER:?}" "${ISSUE_TITLE:?}" "${RUN_URL:?}"
BRANCH="${BRANCH:-}"
plan="$(dirname "${BASH_SOURCE[0]}")/plan.ts"

stop() {
  echo "::error::$1"
  gh issue comment "$ISSUE_NUMBER" --body "No plan was opened: $1 [View the run]($RUN_URL)."
  exit 1
}

# The planner pushes nothing when it needs answers first. Removing the label
# lets the user add it again after answering.
questions() {
  gh issue edit "$ISSUE_NUMBER" --remove-label agent:plan
  gh issue comment "$ISSUE_NUMBER" --body "There is no plan yet. If Claude asked questions above, answer in a comment, for example \`1a 2b\`. Then add the \`agent:plan\` label again."
  exit 0
}

[ -n "$BRANCH" ] || questions
case "$BRANCH" in
  claude/*) ;;
  *) stop "\`$BRANCH\` is not an agent branch." ;;
esac
git fetch --quiet origin "refs/heads/$BRANCH:refs/remotes/origin/$BRANCH" || questions

range="origin/$BASE...origin/$BRANCH"
files="$(git diff --name-only --no-renames "$range")"
[ -n "$files" ] || questions

outside="$(grep -vE '^openspec/changes/[a-z0-9-]+/' <<<"$files" || true)"
if [ -n "$outside" ] || grep -q '^openspec/changes/archive/' <<<"$files"; then
  echo "$files"
  stop "the branch changes files outside one new plan."
fi
changes="$(cut -d/ -f3 <<<"$files" | sort -u)"
[ "$(wc -l <<<"$changes")" -eq 1 ] || stop "the branch contains more than one plan."

# Only the plan's own files are taken from the branch, and they are only read.
git checkout --quiet "origin/$BRANCH" -- "openspec/changes/$changes"
openspec validate "$changes" --strict || stop "OpenSpec found problems in the plan."
table="$(node "$plan" summary "$changes")" || stop "the plan's \`tasks.md\` is not in the expected format."

gh pr create --base "$BASE" --head "$BRANCH" --title "Plan: $ISSUE_TITLE" --body "Closes #$ISSUE_NUMBER

**Merging this approves the plan.** Each task below then becomes an issue, and the agents start on those that are ready.

$table

Read \`proposal.md\` for the scope and \`design.md\` for the decisions. To change the plan, edit the files here before merging. To start over, close this pull request, comment on the issue, remove its \`agent:plan\` label and add it again.

[View the run]($RUN_URL)."
