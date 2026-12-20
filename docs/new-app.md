# Use the agents in another application

An application calls the workflows in this repository, so improvements here reach every application at once. This repository must stay public, or share its workflows under Settings → Actions → General → Access.

1. Copy these files into the application's repository:
   - `.github/workflows/router.yml` and `.github/workflows/agent-review.yml`
   - `.github/workflows/ci.yml` and `.github/workflows/copilot-setup-steps.yml`
   - `.github/actions/setup/action.yml`
   - `.github/agents/`, `.github/copilot-instructions.md` and `.github/ISSUE_TEMPLATE/`
   - `.github/rulesets/main.json`
   - `CLAUDE.md`
   - `openspec/config.yaml`
2. In the copied `router.yml` and `agent-review.yml`, point every `uses:` line at this repository:

   ```yaml
   uses: LukaRelic/ai-testing/.github/workflows/claude-plan.yml@main
   uses: LukaRelic/ai-testing/.github/workflows/plan-tasks.yml@main
   uses: LukaRelic/ai-testing/.github/workflows/claude-implement.yml@main
   uses: LukaRelic/ai-testing/.github/workflows/copilot-assign.yml@main
   uses: LukaRelic/ai-testing/.github/workflows/watch-task.yml@main
   uses: LukaRelic/ai-testing/.github/workflows/cross-review.yml@main
   ```

   To chat with the agents about the application, also add `.github/workflows/chat.yml`:

   ```yaml
   name: Agent chat
   on:
     issue_comment:
       types: [created]
   permissions: {}
   jobs:
     chat:
       uses: LukaRelic/ai-testing/.github/workflows/chat.yml@main
       permissions:
         contents: read
         issues: write
         pull-requests: read
         id-token: write
       secrets:
         ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
         CLAUDE_CODE_OAUTH_TOKEN: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}
         COPILOT_ASSIGN_TOKEN: ${{ secrets.COPILOT_ASSIGN_TOKEN }}
   ```

3. Rewrite the top of `CLAUDE.md`, down to "Working on an issue", for the application.
4. If the application doesn't use Node and npm:
   - Change `.github/actions/setup/action.yml` to install its tools, and `ci.yml` to run its checks. Keep the job name `check`.
   - Under the `claude` job in `router.yml` and the `review` job in `agent-review.yml`, list the commands Claude may run:

     ```yaml
     with:
       check-tools: Bash(pytest),Bash(ruff check .)
     ```

5. Follow [setup.md](setup.md) for the application's repository. Include it in the Claude app's repository access and in the Copilot token.
