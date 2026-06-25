# Flightdeck — Architecture

This directory documents how Flightdeck actually works, in enough detail that the system can be reasoned about, defended, and debugged from the docs alone. Where the code and a comment/spec disagree, these docs describe what the **code** does and flag the gap in [`limitations.md`](limitations.md).

## What Flightdeck is

A personal, local, **loopback-only** dashboard for tracking parallel development work on the MMGIS repo. A Node + TypeScript backend (`server/`) observes reality by shelling out to external tools, correlates everything into a list of `WorkItem`s (each with a pipeline stage, concurrent-state badges, and attention flags), and serves that snapshot at `GET /api/state`. A Vite/React SPA (`web/`) polls that endpoint and renders a kanban board, a "needs my attention" lane, a detail modal, and an embedded xterm.js terminal that can launch or resume Claude Code sessions per worktree over a `/api/terminal` WebSocket.

The system is intentionally **observational**: it never relies on a human or an agent to keep a status doc current. It re-derives the whole picture every poll from `gh`, `git`, an MMGIS deployment `list.sh`, `claude agents --json`, the on-disk Claude Code session transcripts, and local issue `.md` drafts.

## The chapters

| Doc | Covers |
|-----|--------|
| [`data-model.md`](data-model.md) | Every type in `server/src/types.ts` and what each field means |
| [`collectors.md`](collectors.md) | The five collectors: exact command/source, output shape, parsing rules, edge cases |
| [`correlation.md`](correlation.md) | How sources join into `WorkItem`s; stage / badge / attention derivation |
| [`session-attribution.md`](session-attribution.md) | Why a session belongs to the worktree whose **files** it touches, not its launch dir |
| [`state-and-api.md`](state-and-api.md) | Orchestration, fault tolerance (`safe()`), the poll loop, cache, `/api/state` |
| [`terminal.md`](terminal.md) | The `/api/terminal` WebSocket protocol, node-pty spawning, validation, teardown |
| [`frontend.md`](frontend.md) | How the SPA maps state to the board, lane, modal, cards, and terminal |
| [`limitations.md`](limitations.md) | Candid list of sharp edges, single-repo assumptions, latent bugs |

## System overview

Two processes, started together by `npm run dev` (root `package.json`, via `concurrently`):

- **Backend** (`server/`) — `tsx watch src/server.ts`. Express on **127.0.0.1:4317**. Runs a poll loop, holds an in-memory cache, serves `/api/state` and `/api/health`, and hosts the `/api/terminal` WebSocket.
- **Frontend** (`web/`) — `vite --port 4316`. The SPA is served on **4316**; Vite proxies `/api` (HTTP and WS) to `4317` (`web/vite.config.ts`), so the browser only ever talks to one origin.

Ports: **4317** API, **4316** web. Poll interval: **8s** (backend `config.pollIntervalMs`; the SPA independently re-fetches every 8s — see [`state-and-api.md`](state-and-api.md)).

## Data flow

```mermaid
flowchart TD
  subgraph external [External tools / files]
    GH[gh CLI]
    GIT[git CLI]
    LIST[MMGIS list.sh]
    AG[claude agents --json]
    TX[~/.claude/projects/*.jsonl transcripts]
    DR[issue .md drafts]
  end

  subgraph backend [Backend — server/ on 127.0.0.1:4317]
    COL[Collectors\ngithub / git / deployments / agents / drafts]
    COR[Correlator\ncorrelate.ts → WorkItem list]
    CACHE[(in-memory cache\nstate.ts)]
    API[GET /api/state]
    WS[/api/terminal WebSocket\nnode-pty/]
  end

  subgraph frontend [Frontend — web/ SPA on 4316]
    POLL[8s fetch loop]
    BOARD[Board + AttentionLane + Modal]
    TERM[xterm.js terminal]
  end

  GH --> COL
  GIT --> COL
  LIST --> COL
  AG --> COL
  TX --> COL
  DR --> COL
  COL --> COR --> CACHE --> API
  POLL -->|GET /api/state| API
  API --> BOARD
  BOARD -->|launch / resume| TERM
  TERM <-->|WebSocket JSON frames| WS
```

Plain-language version of the path:

1. **Poll loop** (`state.ts → startPolling → refresh`) fires immediately, then every 8s.
2. Each `refresh` calls `collectState(liveDeps())`, which runs the **collectors** in parallel, each wrapped in `safe()` so a single failure degrades to an empty list instead of crashing the snapshot.
3. The **correlator** (`buildWorkItems`) joins all sources into `WorkItem`s, derives each item's `stage`, `badges`, and `attention`.
4. The result replaces the **in-memory cache** (`Snapshot = { items, generatedAt }`).
5. The SPA polls `GET /api/state`, which simply returns the current cache (it does **not** trigger a collection — reads are decoupled from collection).
6. Clicking a card opens the **modal**; launching/resuming a session opens the **terminal**, which connects to `/api/terminal` and bridges keystrokes to a `node-pty`-hosted `claude` process.

## Trust boundary

Everything binds to loopback only. The `/api/terminal` WebSocket spawns an interactive `claude` (arbitrary command execution as the running user); binding to `0.0.0.0` would expose that to the LAN. This is documented inline in `server/src/server.ts` and is the core security assumption of the whole tool — see [`terminal.md`](terminal.md).
