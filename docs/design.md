# Flightdeck — Design

> Consolidated design for a personal cockpit that tracks parallel development
> work — issues, worktrees, local deployments, PRs, reviews, and the Claude Code
> agents driving them — across their whole lifecycle. Standalone repo
> (`~/github/flightdeck`, name is a placeholder). Companion docs:
> `problem-and-features.md` (full feature catalog), `implementation-approaches.md`
> (decision tradeoffs), `agent-interaction-spike.md` (verified agent layer),
> `research-landscape.md` (prior-art survey).

## 1. Problem

You run many work items in parallel, each at a different point in a pipeline, and
you lose track of where each one is — especially which Claude Code session is
driving which worktree. The hand-maintained `MMGIS/docs/superpowers/issues/
STATUS.md` is the manual prototype of this tool; it rots the moment anything
changes and covers only the issue-drafting slice. Flightdeck is the automated,
complete, glanceable version.

## 2. Goals / non-goals

**Goals.** A glanceable board showing every work item's furthest stage + concurrent
states; a "needs my attention" lane; live deployment links; PR/review state with
"reviews awaiting my response"; and the agent layer — which session is on which
worktree, what it's doing, and (stretch) talking to it.

**Non-goals (v1).** Multi-user/sharing; editing issues or code in-app (it links
out, it's not an IDE); anything MMGIS-runtime-specific. It's a personal dev-ops
cockpit.

## 3. Confirmed decisions

| # | Decision | Choice |
|---|----------|--------|
| D1 | How data gets in | **Hybrid** — poll for state *outside* the agent; receive pushed hook events for state *inside* it. Core board never depends on self-report. |
| D2 | Form factor | **Local SPA + thin local backend.** Modern web UI; backend runs `gh`/`git`/`claude agents` and bridges to agents. |
| D3 | Project home | **Standalone repo** in `~/github` (this repo). |
| D3c | tmux for talk-to-agent | **Rejected** — not installed, not needed. Native Claude Code primitives replace it (see §6). |

## 4. The pipeline (stages)

A work item is spined on its **GitHub issue** where one exists (some items begin
as a worktree before an issue). Stages, each independently detectable:

1. Drafting (local `.md`, unreviewed) · 2. Draft reviewed · 3. Posted to GitHub ·
4. In progress (worktree + maybe an agent) · 5. Deployed locally (server on a
port) · 6. PR out · 7. Review activity (awaiting me / others) · 8. Merged.

A card shows its **furthest** stage as the column, plus **badges** for concurrent
states (e.g. *in progress* + *deployed* + *PR out*). Color encodes attention:
red = blocked/failing/owed · amber = waiting on others · green = healthy/ready ·
grey = idle/stale.

## 5. Architecture

```
┌──────────────────────────── Frontend (SPA) ────────────────────────────┐
│  Kanban-by-stage  ·  "Needs my attention" lane  ·  counts header        │
│  Card: title · stage · badges · actions (open PR / open deploy / chat)  │
│  Agent chat panel (stretch)                                             │
└───────────────▲───────────────────────────────────▲────────────────────┘
                │ GET /api/state (poll)              │ WS /api/agent (chat, stretch)
┌───────────────┴───────────────────────────────────┴────────────────────┐
│                      Backend (thin local server)                        │
│  Collectors (poll, cached):                                             │
│    • github   → gh pr status --json, gh issue list, checks, reviews     │
│    • git      → git worktree list (+ per-worktree branch/commits)       │
│    • deploy   → MMGIS skill scripts/list.sh (port, db, server up/down)  │
│    • agents   → claude agents --json (cwd, sessionId, status)           │
│  Ingest (push):                                                         │
│    • POST /hooks ← Claude Code hooks (Stop, Notification, Session*)     │
│    • transcript-staleness watchdog (detect stuck sessions)             │
│  Correlator: joins all sources into one work-item model by issue#/branch/cwd │
│  Agent bridge (stretch): resume/stream a session for chat               │
└──────────────────────────────────────────────────────────────────────┘
```

### Correlation keys (how sources join into one item)

- **branch name** ↔ worktree ↔ PR `headRefName` ↔ deployment dir's `.env`.
- **issue #** ↔ PR (via "Closes #N" / linked) ↔ local draft (via `STATUS.md` or
  front matter).
- **cwd** (`claude agents`) ↔ worktree path ↔ item.
- A small heuristic resolver with explicit fallbacks; surfaces "unmatched"
  sessions/worktrees rather than hiding them.

## 6. Agent layer (verified — see spike doc)

- **Observe / map session→worktree (one-to-many):** poll `claude agents --json`
  → live sessions by `cwd` + `status`. Plus list `~/.claude/projects/<encoded-
  worktree>/<uuid>.jsonl` for **resumable** past sessions (label = first message,
  recency = mtime). A worktree maps to a *set* of UUIDs; cross-reference tags each
  as running-now vs resumable. Solves "which sessions belong to this worktree."
- **Live status / attention:** Claude Code **hooks** push to `POST /hooks` —
  `Stop` (idle + last message blurb), `Notification` (`permission_prompt`/
  `idle_prompt` = blocked/waiting on me), `SessionStart`/`End`. Plus a
  transcript-mtime watchdog for stuck sessions.
- **Interact (decided):** Flightdeck **never attaches to a running external
  terminal.** A session runs in the dashboard only when Flightdeck **owns** it,
  hosted via `node-pty` + `xterm.js` as a real embedded interactive terminal. Two
  entry points: **launch** a fresh session on a worktree, or **resume** a prior
  one with `claude --resume <uuid>` (native interactive, not one-shot turns).
  **No tmux.** See the spike doc.

## 7. Data sources (all available today)

| Signal | Source |
|--------|--------|
| Issue drafts + stage | `MMGIS/docs/superpowers/issues/*.md` + `STATUS.md` (or per-file front matter) |
| Issues / PRs / reviews / checks | `gh pr status --json`, `gh issue list`, `gh pr checks` |
| Worktrees + branches | `git worktree list` |
| Local deployments (port/db/up) | MMGIS deployment skill `scripts/list.sh` |
| Agent sessions | `claude agents --json` + hooks + transcript mtime |

Every Must/Should feature is computable from `gh` + `git` + `list.sh` +
`claude agents`. No new tracking infra needed for the core board.

## 8. Build order

1. **Core read-only board** — backend collectors (github/git/deploy/agents) +
   correlator + `/api/state`; SPA kanban + "needs my attention" lane + counts.
   Delivers ~all Must/Should value.
2. **Live status push** — hooks `POST /hooks` + watchdog; busy/idle/blocked on
   cards in real time.
3. **Embedded terminal** — `node-pty`+`xterm.js` panel; **launch** a new session
   on a worktree and **resume** a prior one (`claude --resume <uuid>`) natively in
   the dashboard. Worktree→UUID picker from `~/.claude/projects/` + `claude
   agents --json`.

Each step is independently useful and shippable.

## 9. Tech (proposed, to confirm in the plan)

Backend: Node (matches `claude`, `node-pty`, and the existing skill tooling),
single small server, child-process shell-outs + a poll loop + a tiny event
ingest endpoint, in-memory cache. Frontend: a modern lightweight SPA (framework
TBD in the plan — leaning Vite + a minimal component layer; the UI is small).
One `npm run dev` to launch both. No database in v1 (state is derived/ephemeral);
revisit only if we want history/timeline.

## 10. Decisions & remaining open questions

**Decided (2026-06-24):**

- **Sequencing:** the **read-only board is v1**; the embedded
  launch/resume terminal is the **next milestone** (fast-follow), not v1.
- **Scope:** a **general cockpit** for work across `~/github`, **MMGIS-first**
  (MMGIS is the proving ground; nothing hardcodes it).
- **Drafting-stage truth:** per-draft stage moves into **YAML front matter** in
  each issue `.md` (machine-readable, travels with the file); `STATUS.md` is
  derived/retired.
- **Agent interaction:** observer of all sessions; owns only the ones it
  **launches** or **resumes** into an embedded `node-pty`+`xterm.js` terminal.
  Never attaches to running external terminals.

**Open (resolve in the implementation plan):**

- **Frontend framework** — leaning Vite + a minimal component layer; confirm in
  the plan.
- Exact hook event names/payloads — verify against the official hooks reference
  when wiring milestone 2.
