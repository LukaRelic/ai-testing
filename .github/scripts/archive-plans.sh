#!/usr/bin/env bash
# Opens a pull request for each finished plan that moves it to the archive and
# merges its requirements into openspec/specs/.
set -euo pipefail

: "${BASE:?}" "${FINISHED:?}"

gh auth setup-git
git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'

for change in $FINISHED; do
  branch="openspec/archive-$change"
  if git ls-remote --exit-code --heads origin "refs/heads/$branch" >/dev/null; then
    echo "$branch already exists"
    continue
  fi
  git switch --quiet --force-create "$branch" "origin/$BASE"
  # Every task's issue is closed, so tick the boxes that the builders left alone.
  sed -i 's/^\([[:space:]]*\)- \[ \]/\1- [x]/' "openspec/changes/$change/tasks.md"
  openspec archive "$change" --yes
  git add openspec
  git commit --quiet -m "Archive the $change plan"
  git push --quiet origin "$branch"
  gh pr create --base "$BASE" --head "$branch" --title "Archive the $change plan" --body "Every task in this plan is finished. This moves the plan to the archive and adds its requirements to \`openspec/specs/\`, where the next plan will read them."
done
