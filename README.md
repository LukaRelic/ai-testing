# ai-testing

A control centre for agent-driven development on GitHub, using Claude and GitHub Copilot. Each application lives in its own repository and calls the shared agent workflows here. The small web service in `src/` is for testing the platform.

| Stage | Status |
|---|---|
| Starter app, CI, agent rules, issue form | Built |
| Claude: labelled issue to pull request | Built |
| Copilot: router and implementer persona | Built |
| Cross-review between Claude and Copilot | Planned |
| Planner: spec issue to sub-issues | Planned |
| Orchestrator service | Only if Actions is not enough |

## How it works

1. Open an issue with the **Spec** form.
2. Read it, then add the `agent:claude` or `agent:copilot` label.
3. That agent implements it and opens a pull request with a handoff note for the next agent.
4. CI tests it.
5. A person reviews and merges it.

Follow [docs/setup.md](docs/setup.md) before the first run. To use the agents in another repository, see [docs/new-app.md](docs/new-app.md).

## Run the app

Needs Node 24 or later.

```
npm ci
npm run check
npm start
```

The app answers at `http://localhost:3000/health`.
