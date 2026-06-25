# Flightdeck

A personal cockpit for parallel development work.

You run many work items at once — drafting an issue, an agent working a worktree,
a dev server on some port, a PR awaiting review — and lose track of which is
where. Flightdeck is one glanceable board that shows every work item's stage and
what needs your attention, by **observing reality** (`gh`, `git`, local dev
servers, `claude agents`) rather than relying on you or your agents to keep a
status doc current.

> Status: **v1 (read-only board) implemented.** Observes GitHub PRs/issues, git
> worktrees, local MMGIS deployments, and `claude agents` sessions, and renders a
> glanceable kanban + "needs my attention" lane. The embedded launch/resume
> terminal is the next milestone. Name is a placeholder — rename freely.

## Run it

```bash
npm install
npm run dev
```
- Board: http://localhost:4316
- API: http://localhost:4317/api/state

Prereqs: `gh` authenticated, `claude` on PATH, MMGIS checked out at
`~/github/MMGIS`. See [`docs/RUNBOOK.md`](docs/RUNBOOK.md) for details and a
no-browser API smoke test.

## What it tracks

Each work item, across its lifecycle: **drafting → posted to GitHub → in progress
(worktree + agent) → deployed locally (clickable port) → PR out → reviews
awaiting my response → merged.** Plus the agent layer: which Claude Code session
is on which worktree, whether it's busy / idle / blocked, and (stretch) talking
to it from the dashboard.

## How it works (in brief)

- **Hybrid data:** poll for state *outside* the agent (GitHub PRs/reviews, git
  worktrees, open dev-server ports); receive pushed Claude Code **hook** events
  for state *inside* the agent (running / idle / blocked). The core board never
  depends on agent self-report, so it can't rot.
- **Local SPA + thin backend:** a modern web UI over a small local server that
  shells out to `gh`, `git`, the MMGIS deployment skill's `list.sh`, and
  `claude agents --json`.
- **No tmux.** The agent layer uses native Claude Code primitives
  (`claude agents`, hooks, stream-json, remote control) — verified, see the
  spike doc.

## Docs

- [`docs/design.md`](docs/design.md) — consolidated design / spec **(start here)**
- [`docs/problem-and-features.md`](docs/problem-and-features.md) — problem + prioritized feature catalog
- [`docs/implementation-approaches.md`](docs/implementation-approaches.md) — the key decisions and their tradeoffs
- [`docs/agent-interaction-spike.md`](docs/agent-interaction-spike.md) — verified agent-layer spike (observe / status / talk)
- [`docs/research-landscape.md`](docs/research-landscape.md) — survey of existing multi-agent orchestrators and what they lack
- [`docs/research-notes-raw.md`](docs/research-notes-raw.md) — raw research notes
