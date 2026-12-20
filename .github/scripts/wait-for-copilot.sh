#!/usr/bin/env bash
# Waits until Copilot has finished an issue. GitHub sends no event for that, but
# the end of this run does start the review loop.
set -euo pipefail

: "${GH_REPO:?}" "${ISSUE_NUMBER:?}"
minutes="${WAIT_MINUTES:-60}"

query='query($owner: String!, $name: String!, $issue: Int!) {
  repository(owner: $owner, name: $name) { issue(number: $issue) {
    closedByPullRequestsReferences(last: 10, includeClosedPrs: true) { nodes { number headRefName } } } } }'

for ((minute = 0; minute < minutes; minute++)); do
  # The newest pull request counts, as an earlier attempt may have been closed.
  pull="$(gh api graphql -f query="$query" -f owner="${GH_REPO%/*}" -f name="${GH_REPO#*/}" -F issue="$ISSUE_NUMBER" \
    --jq '[.data.repository.issue.closedByPullRequestsReferences.nodes[] | select(.headRefName | startswith("copilot/")) | .number] | max // empty')" || pull=''
  if [ -n "$pull" ]; then
    last="$(gh api --paginate "/repos/$GH_REPO/issues/$pull/timeline?per_page=100" \
      --jq '.[] | .event | select(startswith("copilot_work_"))' | tail -n 1)" || last=''
    case "$last" in
      copilot_work_finished*)
        echo "Copilot finished pull request $pull."
        exit 0
        ;;
    esac
  fi
  sleep 60
done
echo "Copilot has not finished after $minutes minutes. The review loop's schedule takes over."
