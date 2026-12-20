#!/usr/bin/env bash
# Starts the review loop whenever something changes in a task's pull request,
# and every few minutes besides, until the task is closed. GitHub sends no event
# when Copilot finishes, sometimes loses a run, and its schedules are unreliable.
set -euo pipefail

: "${GH_REPO:?}" "${ISSUE_NUMBER:?}" "${REVIEW_WORKFLOW:?}"
minutes="${WATCH_MINUTES:-330}"
every="${NUDGE_MINUTES:-10}"
pause="${POLL_SECONDS:-60}"

query='query($owner: String!, $name: String!, $issue: Int!) {
  repository(owner: $owner, name: $name) { issue(number: $issue) { state
    closedByPullRequestsReferences(last: 10, includeClosedPrs: true) { nodes { number state headRefOid } } } } }'

seen=''
quiet=0
for ((minute = 0; minute < minutes; minute++)); do
  # A failed request only delays this by a minute.
  task="$(gh api graphql -f query="$query" -f owner="${GH_REPO%/*}" -f name="${GH_REPO#*/}" -F issue="$ISSUE_NUMBER" \
    --jq '.data.repository.issue | .state + " " + ([.closedByPullRequestsReferences.nodes[] | select(.state == "OPEN") | "\(.number) \(.headRefOid)"] | last // "")')" || task=''
  read -r state pull head <<<"$task" || true
  if [ "$state" = CLOSED ]; then
    echo "Issue $ISSUE_NUMBER is closed."
    exit 0
  fi
  if [ -n "$pull" ]; then
    events="$(gh api --paginate "/repos/$GH_REPO/issues/$pull/timeline?per_page=100" \
      --jq '.[] | select(.event == "copilot_work_finished") | .created_at')" || events='unknown'
    now="$pull $head $events"
    if [ "$events" != unknown ] && [ "$now" != "$seen" ] || [ "$quiet" -ge "$every" ]; then
      echo "Starting the review loop for pull request $pull."
      if gh workflow run "$REVIEW_WORKFLOW"; then
        quiet=0
        [ "$events" = unknown ] || seen="$now"
      fi
    fi
  fi
  quiet=$((quiet + 1))
  sleep "$pause"
done
echo "The task is still open after $minutes minutes. Only the events and schedule of the review loop look after it now."
