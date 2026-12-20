# ai-testing

A control centre for agent-driven development on GitHub, using Claude and GitHub Copilot. Each application lives in its own repository and calls the shared agent workflows here. The small web service in `src/` is for testing the platform.

| Stage | Status |
|---|---|
| Starter app, CI, agent rules, issue form | Built |
| Claude: labelled issue to pull request | Built |
| Copilot: router and implementer persona | Built |
| Cross-review between Claude and Copilot, with automatic merging | Built |
| Planner: idea to OpenSpec plan to ordered tasks | Built |
| Orchestrator service | Only if Actions is not enough |

## How it works

For an application or a larger feature:

1. Open an issue with the **Idea** form and add the `agent:plan` label.
2. Claude asks its questions, or opens a pull request with an OpenSpec plan.
3. You merge that pull request to approve the plan.
4. Each task becomes an issue. Agents start on those that are ready, at most two at a time.
5. The agent that didn't build a task reviews it, and the builder fixes what it finds, at most twice. Work that passes its tests and its review is merged, which starts the next tasks with the handoff notes from the earlier ones.
6. If the agents get stuck, the pull request gets the `needs-you` label and waits for you. The other tasks go on.
7. When everything is done, a last pull request archives the plan and records what the application now does in `openspec/specs/`. Merge it after trying the application.

To talk something through first, open an issue labelled `chat` and mention `@claude`, `@copilot` or both in a comment. They answer there and change nothing.

For a single small change:

1. Open an issue with the **Spec** form.
2. Read it, then add the `agent:claude` or `agent:copilot` label.
3. That agent implements it and opens a pull request with a handoff note for the next agent.
4. CI tests it, the other agent reviews it, and it is merged.

Follow [docs/setup.md](docs/setup.md) before the first run. To use the agents in another repository, see [docs/new-app.md](docs/new-app.md).

## Run the app

Needs Node 24 or later.

```
npm ci
npm run check
npm start
```

The app answers at `http://localhost:3000/health`.
