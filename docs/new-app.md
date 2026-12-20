# Use the agents in another application

An application calls the workflows in this repository, so improvements here reach every application at once. This repository must stay public, or share its workflows under Settings → Actions → General → Access.

1. Copy these files into the application's repository:
   - `.github/workflows/router.yml` and `.github/workflows/agent-review.yml`
   - `.github/workflows/chat.yml`, if you want to chat with the agents about the application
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
   uses: LukaRelic/ai-testing/.github/workflows/cross-review.yml@main
   ```

   A copied `chat.yml` needs no change. It gets its scripts from the repository it is in, so copy `.github/scripts/copilot-chat.sh` too.

3. Rewrite the top of `CLAUDE.md`, down to "Working on an issue", for the application.
4. If the application doesn't use Node and npm:
   - Change `.github/actions/setup/action.yml` to install its tools, and `ci.yml` to run its checks. Keep the file name, the job name `check` and the `workflow_dispatch` trigger.
   - Under the `claude` job in `router.yml` and the `review` job in `agent-review.yml`, list the commands Claude may run:

     ```yaml
     with:
       check-tools: Bash(pytest),Bash(ruff check .)
     ```

5. Follow [setup.md](setup.md) for the application's repository. Include it in the Claude app's repository access and in the Copilot token.
