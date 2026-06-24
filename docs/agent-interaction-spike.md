# Spike — Agent Interaction Layer (observe, status, talk-to-agent)

> Outcome of a real spike run on Carson's machine, 2026-06-24. Answers "why is
> tmux necessary, and can we wrap the agent in the frontend?" Verdict up front:
> **tmux is not necessary and isn't even installed — Claude Code ships native
> primitives that do this better.**

## The question

To "talk to a running agent from the dashboard," the dashboard needs to (1) know
which sessions exist and which worktree each is on, (2) know what each is doing
(busy / idle / blocked), and (3) send a message to one and get its reply. The
naive answer from the external research was "worktree + tmux + `send-keys`."
This spike checked what's actually true on this machine.

## What was verified (live, this machine)

`claude` is at `~/.local/bin/claude`. **`tmux` is not installed.** The CLI
exposes purpose-built features for exactly this use case:

| Capability | Command | Verified result |
|---|---|---|
| **List live sessions** | `claude agents --json` | Returns a JSON array, **no TTY needed**. Each entry: `pid`, `cwd`, `kind` (`interactive`), `startedAt`, `sessionId`, `status` (`idle`/`busy`). |
| Include finished | `claude agents --json --all` | adds completed sessions |
| Filter by directory | `claude agents --cwd <path>` | sessions under a path |
| Start a managed agent | `claude --bg` / `--background` | starts a background agent, returns immediately, managed via `claude agents` |
| Resume a session | `claude -r <sessionId>` / `--from-pr <n>` | resume by id, or **by linked PR number/URL** |
| Programmatic turn | `claude -p --input-format stream-json --output-format stream-json` | structured streaming I/O |
| Drive from elsewhere | `claude --remote-control [name]` | enables Anthropic Remote Control (claude.ai/phone relay) |
| Live status events | hooks (`Stop`, `Notification`, …) | per-session events with `session_id`/`cwd`/`transcript_path` |

### The headline result

`claude agents --json` already returned, live, every running session on the
machine — including several under `/Users/cdavis/github/MMGIS` and others under
`note-taker`, `bass-lessons`, `llm-conventions-impact` — each with its `cwd`,
`sessionId`, and `status`. **This single command solves the stated #1 pain — "I
lose which session is on which worktree" — natively, with no transcript parsing,
no tmux, no convention change.** Sample entry:

```json
{ "pid": 11277, "cwd": "/Users/cdavis/github/MMGIS", "kind": "interactive",
  "startedAt": 1781621039949,
  "sessionId": "9384c161-5a3b-472d-bb85-fa55b79ce8f2", "status": "idle" }
```

## Why tmux was proposed, and why we don't need it

tmux is only required when you want to attach to an interactive process you
launched **outside** the controlling program, by owning its pseudo-terminal and
screen-scraping it (`send-keys` / `capture-pane`). That's a workaround for tools
that have no API. Claude Code **has an API** (`claude agents`, background agents,
remote control, hooks, stream-json), so we get observe + status + message through
supported channels instead of scraping a TUI. Bonus: scraping a TUI gives you the
*rendered screen* (ANSI, redraws) — messy; the native channels give structured
JSON.

## "Can we wrap it in the frontend?" — depends on who owns the session

A Claude Code expert agent confirmed the limits (sources at bottom). The honest
split:

### Observe + status — fully native, low-risk (ship in v1)

Backend polls `claude agents --json` and ingests **HTTP hooks** (`type: "http"`,
POST to `localhost`). Both confirmed supported. Frontend renders a card per
session with busy/idle/blocked + a "needs me" badge. This is the whole monitoring
story and it carries zero risk.

### Interact — the decided model (2026-06-24)

**Hard rule: Flightdeck never attaches to or injects into a running external
terminal.** (There's no supported local API for that anyway — no IPC socket, no
`claude agents send`; only the TTY Agent View or cloud Remote Control can touch a
live hand-launched session, and we're not using either.) Instead, every session
that runs *in Flightdeck* is one **Flightdeck owns**, via `node-pty` +
`xterm.js`. Two entry points, nothing else:

1. **Launch** — Flightdeck starts a fresh `claude` session on a worktree inside a
   pty it owns; `xterm.js` renders it. Flightdeck records `worktree → uuid` at
   launch (can pin it with `--session-id <uuid>`).
2. **Resume** — Flightdeck runs `claude --resume <uuid>` inside an owned pty to
   pick up a prior session natively in the dashboard (full interactive TUI, not
   one-shot turns).

This **dissolves the earlier "launcher vs observer" fork**: Flightdeck is an
*observer* of all sessions and *owns* only the ones it launches or resumes.

#### Worktree ↔ sessions mapping (one-to-many, verified)

- **Resumable sessions on disk:** `~/.claude/projects/<encoded-cwd>/<uuid>.jsonl`,
  where `<encoded-cwd>` is the launch directory with `/`→`-` (e.g.
  `/Users/cdavis/github/MMGIS` → `-Users-cdavis-github-MMGIS`). Listing that
  directory gives every resumable UUID for the worktree. Verified live: main
  MMGIS = 46 sessions, `MMGIS-card-plugin` = 4 → confirms multiple sessions per
  worktree. Each `.jsonl` yields a label (first user message) and recency (mtime)
  for the resume picker.
- **Live sessions:** `claude agents --json` (keyed by `cwd`, with `status`).
  Cross-reference to tag each UUID as *running now* vs *resumable*.
- Match by worktree path; handle sessions launched from a **subdir** of a
  worktree (their `<encoded-cwd>` is the subdir) via prefix matching.

#### Concurrency note

`claude --resume` opens a **new process on the saved transcript** (it does not
re-attach to a live one). Since we never touch running terminals, this only
matters if you resume a UUID that is *also* live elsewhere — avoid by resuming
only sessions `claude agents --json` reports as not-running, or `--fork-session`
to branch. In the normal flow you resume sessions you'd left off, so this is a
non-issue.

The lighter `claude -p --resume <id> "msg"` one-shot path exists but is
**explicitly not the model** — Carson wants native resume into the dashboard, not
single messages.

## Recommended agent-layer architecture

- **Observe** → poll `claude agents --json` every few seconds. Source of truth
  for "what sessions exist, where, busy/idle." Join `cwd` → worktree → work item.
- **Live status / attention** → Claude Code **hooks** push events to the
  dashboard backend: `Stop` (went idle + last message as a free status blurb),
  `Notification` (`permission_prompt`/`idle_prompt` = **blocked / waiting on
  you** → drives the "needs me" lane), `SessionStart`/`SessionEnd`. Pair with a
  **transcript-staleness watchdog** (`.jsonl` mtime) to catch *stuck* sessions
  that emit no event.
- **Interact** → `node-pty` hosts a `claude` process (a fresh **launch** or
  `claude --resume <uuid>`), `xterm.js` renders it as a real embedded terminal.
  Never attach to external running terminals. Worktree→UUIDs from the on-disk
  `~/.claude/projects/` dirs + `claude agents --json`.
- **No tmux** in any path.

## Resolved (Claude Code expert agent, 2026-06-24)

- `claude agents --json`: **supported**, no TTY needed — observe + map (verified).
- **HTTP hooks** (`type:"http"` → POST localhost): **supported, documented** —
  the live-status feed. Useful events: `SessionStart`/`SessionEnd`, `Stop`
  (idle), `PreToolUse`/`PostToolUse` (activity), and a permission/notification
  event for "blocked / waiting on you." Payloads carry `session_id`, `cwd`,
  `transcript_path`. (Exact event names/payloads: verify against the official
  hooks reference at build time — the two research passes disagreed on minor
  naming.)
- **No local message-injection API** for a live interactive session; **no
  `claude agents send`**. Confirmed. → clean chat requires Flightdeck-owned
  sessions (above).
- **Remote Control** = Anthropic cloud relay only; no localhost attach surface.
- `--from-pr`: resumes a session linked to a PR; link is local-only and created
  when Claude creates the PR. A convenience, not a control channel.

## Net effect on the project

The agent layer drops from "risky tmux/pty research project" to "consume native
Claude Code primitives." Observe + status + session↔worktree mapping are
**effectively free** and can ship in v1; two-way chat is a contained follow-on
with a known-good fallback (xterm.js+node-pty) even in the worst case.
