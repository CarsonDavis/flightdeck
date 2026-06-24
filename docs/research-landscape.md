# Multi-Agent Coding Dashboard Landscape

**Date:** 2026-06-24
**Question:** What existing tools, dashboards, and patterns exist for managing many parallel AI coding agents (each in its own git worktree, on its own GitHub issue/PR), and what should I borrow when building a personal "kanban of work items across stages" dashboard with live agent status and the ability to talk to a running session?

## Executive Summary

There is a crowded field (~20 tools as of mid-2026) of orchestrators that spin up multiple Claude Code / Codex agents in parallel git worktrees, but they cluster around a different problem than yours. Almost all of them optimize for **launching and reviewing** parallel agents (spawn N agents on one task, diff/compare, merge the winner). **None of the surveyed tools track an issue across the full lifecycle you described** — local draft → pushed issue → assigned agent → running dev server on a port → open PR → reviews awaiting response — and the awesome-list curator explicitly notes the gap: most tools do *not* do real-time GitHub PR/issue status, dev-server port tracking, or interactive conversation with a running agent ([awesome-agent-orchestrators][13]). So your dashboard is a genuinely under-served niche; you'll borrow mechanisms more than clone a whole tool.

The strongest things to borrow:
- **Worktree + tmux as the substrate** (Claude Squad, uzi, muxtree). It's the dominant DIY pattern, and tmux gives you "talk to a running agent" for free via `tmux send-keys` ([uzi][10], [Claude Squad][3]).
- **Claude Code hooks as the live-status feed.** Hooks emit `session_id`, `transcript_path`, `cwd`, and event-specific data, and can POST straight to your dashboard via an **`http` hook type** — including events purpose-built for your needs: `WorktreeCreate/Remove`, `Notification` with `idle_prompt`/`permission_prompt` matchers, `Stop` (with `last_assistant_message`), and `TeammateIdle` ([Claude Code Docs - Hooks][15]).
- **`gh pr status --json reviewDecision`** for the PR/review stages — it natively splits "PRs you created" from "PRs requesting your review" and exposes `reviewDecision` (`CHANGES_REQUESTED` = "review awaiting your response") ([gh pr status][23]).
- **Emdash's `$EMDASH_PORT` injection** as the model for the "dev server running on a clickable port" stage ([Augment Code][1]).
- **Kanban glanceability rules**: key info on the card, color = attention-needed, archive merged items, don't over-column ([IxDF][25], [Gmelius][26]).

The right architecture is a **hybrid**: a polling collector for things that live *outside* the agent (git worktree state, GitHub PR/review status, open ports) plus a hooks-driven event sink for things that live *inside* the agent (running / idle / blocked / last message).

---

## 1. The tool landscape

Tools fall into three buckets. Bucket A (launch-and-compare parallel agents) is the most populated; bucket B (issue-driven autonomous pipelines) is closest to your "issue → assigned agent" flow; bucket C is the DIY tmux substrate.

### A. Parallel-session managers (worktree + review UI)

| Tool | Repo | License | UI | Isolation | Notable for you |
|---|---|---|---|---|---|
| **Claude Squad** | `smtg-ai/claude-squad` | AGPL-3.0 | TUI | worktree + tmux | Terminal-first, fast (6 sessions <5s); tmux substrate makes "talk to agent" trivial ([Augment Code][1], [Nimbalyst][2]) |
| **Crystal → Nimbalyst** | `stravu/crystal` (deprecated Feb 2026) | MIT | Electron desktop + iOS | worktree | Successor Nimbalyst adds a **native iOS app to review diffs, resume sessions, and monitor long-running work** remotely ([Crystal][4], [Nimbalyst][2]) |
| **Conductor (conductor.build)** | conductor.build (Mac app; OSS status unclear) | — | Mac app | worktree | Diff-first review UX: sidebar + detail pane + diff; strong PR flow ([Nimbalyst][2]) |
| **Microsoft Conductor** | `microsoft/conductor` | MIT | CLI + web dashboard | — | YAML parallel groups; Copilot + Anthropic Agents SDK support ([Augment Code][1]) |
| **Emdash** (YC W26) | `generalaction/emdash` | Apache-2.0 | Electron | worktree (local or SSH) | **Task intake from GitHub/Linear/Jira**, PR creation, **`$EMDASH_PORT` injection for dev servers** ([Augment Code][1]) |
| **Composio Agent Orchestrator** | `ComposioHQ/agent-orchestrator` | MIT | web (localhost:3000) + CLI | worktree + tmux | **Kanban-style web view**; **autonomous PR lifecycle** (CI retry, crash recovery, responds to review comments) ([Augment Code][1]) |
| **Vibe Kanban** | `BloopAI/vibe-kanban` | Apache-2.0 | web Kanban | worktree | True Kanban board (To Do/In Progress/Review/Done), MCP-driven cards, in-app browser preview + diffs; **Bloop shut down ~Apr 2026, now community-maintained** ([Augment Code][1], [Nimbalyst][2]) |
| **Sculptor** | (OSS status unclear) | — | desktop | containers | Container isolation + **"pairing mode"** for live interaction ([Nimbalyst][2]) |
| **Mux** | — | AGPL-3.0 | desktop + browser | workspaces | Local/remote execution; browser UI for **remote monitoring** ([Nimbalyst][2]) |
| **Opcode** | — | AGPL-3.0 | desktop GUI | — | Claude Code GUI with background agents ([Nimbalyst][2]) |
| **Superset / Paneflow** | — | (Paneflow MIT) | IDE / native panes | worktree | Paneflow is branch/session-aware GPU panes; Superset is an IDE-style worktree manager + MCP server ([Nimbalyst][2]) |

### B. Issue-driven autonomous pipelines (closest to your stages 2→3→5)

- **Baton** (`mraza007/baton`) — **polls GitHub Issues**, runs an agent per issue in an isolated worktree, one `WORKFLOW.md` config + Jinja2 prompt templates, concurrency control. CLI-only, color-coded logs ([Augment Code][1]).
- **sortie** (`sortie-ai/sortie`) — "turns issue tracker tickets into autonomous coding agent sessions" — exactly your stage 2 → stage 3 transition ([awesome-agent-orchestrators][13]).
- **Bernstein** (`chernistry/bernstein`, Apache-2.0) — planning-to-merge pipeline with deterministic scheduling, a local HTTP task server, pre-merge verification gates, and a web view for task-graph inspection. "Zero LLM tokens on coordination" (coordination is plain code, not an agent) ([Augment Code][1]).
- **gnap** (`farol-team/gnap`) — uses a **shared git repo as a persistent task board** (todo/doing/done). Interesting model: status lives in git; the dashboard just reads it ([awesome-agent-orchestrators][13]).

### C. DIY tmux + worktree substrate

- **uzi** — lightweight CLI wrapping tmux + worktrees; deliberately unix-y ([uzi][10]).
- **muxtree** (`b-d055`) — "dead-simple worktree + tmux sessions" ([muxtree][14]).
- **claude-swarm** (`parruda/claude-swarm`, Ruby) — a *lead* Claude delegating to a **tree of sub-agents over MCP**, topology in YAML. Delegation, not worktree-per-issue ([claude-swarm][22]). (`ccswarm` by nwiizo is a Rust variant; several unrelated repos share the name.)
- **hcom** (`aannoo/hcom`) — "hook your agents together so they can message, watch, and spawn each other" — inter-agent messaging built on hooks ([awesome-agent-orchestrators][13]).
- **Claude Code "agent teams"** — Anthropic's first-party multi-session orchestration, with a dedicated `TeammateIdle` hook ([Claude Code Docs][12], [Hooks][15]).

**Verdict on cloning:** the closest single starting points are **Composio Agent Orchestrator** (has the Kanban web view + autonomous PR handling) and **Vibe Kanban** (clean board UX, Apache-2.0, community-maintained), with **Baton/sortie** as the model for issue-driven assignment. But none track your full 6-stage lifecycle, so expect to assemble rather than fork.

---

## 2. How they surface worktree state, ports, and PR/review status

**Worktree state.** Everyone uses `git worktree` for isolation; the modern signal is that Claude Code now emits **`WorktreeCreate` / `WorktreeRemove` hook events**, so a dashboard can track worktree lifecycle from the agent itself rather than scanning `git worktree list` ([Hooks][15]). The DIY tools just shell out to `git worktree` and name the tmux session after the branch (Claude Squad, uzi).

**Dev server ports.** The best-articulated pattern is **Emdash's `$EMDASH_PORT` environment-variable injection** plus per-workspace setup/teardown scripts — each worktree's dev server is told which port to bind, so the manager always knows the URL and avoids collisions ([Augment Code][1]). For a dashboard you'd reverse this: either inject the port (Emdash style) or detect it (`lsof -iTCP -sTCP:LISTEN` / probe the port) and render a clickable `localhost:PORT` link. Vibe Kanban sidesteps detection by embedding its own browser preview pane ([Augment Code][1]).

**PR / review status.** This is almost universally done through the **GitHub CLI / API**, not scraping:
- `gh pr status` natively groups PRs into **current branch**, **created by you**, and **requesting your review** — directly mirroring your stages 5 and 6 ([gh pr status][23]).
- `--json` exposes **`reviewDecision`** (`APPROVED` / `CHANGES_REQUESTED` / `REVIEW_REQUIRED`), plus `reviewRequests`, `latestReviews`, `statusCheckRollup`, `mergeStateStatus`, `mergeable`, `updatedAt`. Your stage 6 ("reviews left by others awaiting response") = `reviewDecision == CHANGES_REQUESTED`, or `latestReviews` timestamped after your last push. CI badges come from `statusCheckRollup` ([gh pr status][23]).
- `gh pr list --json reviewDecision` returns this for many PRs in one cheap call — ideal to poll on an interval.
- For **thread-level** review detail (inline comments, not just the rollup), `gh pr view --json reviews` is insufficient (body+state+author only); use raw GraphQL or the **`agynio/gh-pr-review`** extension, which is explicitly "LLM-ready" for agents that read/reply/resolve threads ([gh-pr-review][24]).

Composio's orchestrator is the one tool that closes the loop autonomously — it detects CI failures, retries, and **responds to review comments** as part of the PR lifecycle ([Augment Code][1]).

---

## 3. Patterns for live agent communication

There are two clean mechanisms, and they have very different ergonomics.

**(a) tmux `send-keys` — drive the interactive CLI.** Because agents run inside tmux panes, you "talk to" one by sending keystrokes into its pane. uzi exposes this directly as `uzi broadcast -- "Refine the previous response..."`, which types a follow-up prompt into all active agents; `uzi exec --all -- yarn dev` runs a command across every worktree ([uzi][10]). Claude Squad attaches to the same panes for manual interaction ([Augment Code][1]). Pros: works with the normal interactive session, no API, you see exactly what the human sees. Cons: it's screen-scraping a terminal; parsing "is it done?" from pane text is brittle (which is what hooks solve).

**(b) Headless / SDK / `--resume` — drive programmatically.** `claude --resume <session_id> -p "..."` re-enters a session by id, and the Claude Agent SDK exposes in-process `options.hooks` callbacks. This is the clean path for sending a message to a specific session and getting structured output back ([Hooks][15]).

**Observing a running session (the status feed).** Claude Code **hooks** are the primary surface. Every hook delivers `session_id`, `transcript_path`, `cwd`, `permission_mode`, and optional `agent_id`/`agent_type` ([Hooks][15]). The events that map to your stages and status lights:

| Hook event | Fires when | Dashboard meaning |
|---|---|---|
| `SessionStart` (`source`, `model`) / `SessionEnd` | session opens/closes | agent started / agent gone (stage 3 on/off) |
| `UserPromptSubmit` (`prompt`) | a prompt is sent | "tasked with: …" |
| `PreToolUse` (`tool_name`, `tool_input`) | before each tool call | "currently: running `npm test` / editing X" |
| `Stop` (**`last_assistant_message`**) / `SubagentStop` | Claude finishes a turn | **idle / awaiting input** + free status line |
| `Notification` (`notification_type`: `idle_prompt`, `permission_prompt`) | needs attention | **blocked / waiting on you** |
| `TeammateIdle` | agent-team teammate about to idle | teammate free |
| `WorktreeCreate` / `WorktreeRemove` | worktree lifecycle | track worktrees natively |
| `TaskCreated` / `TaskCompleted` | task lifecycle | progress within a session |

Crucially, hooks support an **`http` delivery type** that POSTs the event JSON to a URL — so your dashboard can be a webhook receiver and get pushed events with no polling ([Hooks][15]). The `transcript_path` JSONL (`~/.claude/projects/<project>/<session>.jsonl`) can also be tailed directly to render the live conversation; read it as newline-delimited JSON ([Hooks][15], [Observability][17]).

A real implementation ([I Built my own Observability for Claude Code][17]): a `Stop` hook parses the transcript after each turn, uses a **per-session state file tracking the last processed line** for de-dup, and queues to `~/.claude/state/pending_traces.jsonl` when the sink is offline (drained on reconnect). Important caveat: a `Stop`-only design captures events *only when Claude responds* — it does **not** detect "stuck/idle" on its own. For that, combine the `Notification`/`idle_prompt` event with a watchdog that polls transcript mtime / turn-count for staleness.

---

## 4. Dashboard / kanban UX patterns

The kanban literature is consistent on what keeps a board glanceable rather than cluttered ([IxDF][25], [Gmelius][26]):

- **Put the key info on the card.** The board exists to answer "what's the status?" at a glance; the reader should never have to open a card to learn the stage, branch, and whether it needs them ([IxDF][25]).
- **Use color for attention, not decoration.** Encode *attention-needed*, not just category: e.g. red = changes-requested awaiting you (stage 6), amber = agent blocked/idle (`idle_prompt`), green = dev server up and reachable (stage 4) ([Gmelius][26]).
- **WIP limits double as a health metric.** Capping a column forces flow; for you, the *count* in "blocked / awaiting input" is itself a glanceable alarm — if 8 of your agents are waiting on you, the board should scream it ([Gmelius][26]).
- **Don't over-column.** Map the real workflow first; keep names clear; **archive merged/closed items** so the board stays scannable ([Gmelius][26]). Your six stages are near the comfortable upper bound — consider collapsing "drafting locally" + "pushed to GitHub" into one "issue" column with a sub-badge if they rarely diverge, and auto-archiving merged PRs.
- **Swimlanes for grouping.** If you span multiple repos, one swimlane per repo keeps cross-repo work legible on one board ([Gmelius][26]).

For *agent* dashboards specifically, the cross-tool pattern is **sidebar (session list) + detail pane + diff view** (Conductor), and the differentiating feature buyers cite is *remote* monitoring — Nimbalyst's iOS app and Mux's browser UI both exist so you can watch long-running agents from your phone ([Nimbalyst][2]). A clickable port link and a clickable PR link per card are the two affordances your spec calls for that most tools lack.

---

## 5. Data-gathering: poll/scrape vs. agent self-report

The clean design splits by *where the state lives*:

- **State outside the agent → poll/scrape autonomously.** GitHub PR/review status (`gh pr status --json`), CI (`statusCheckRollup`), git worktree list, and open dev-server ports (`lsof` / probe) are external facts the agent doesn't reliably know. Polling is simple, robust, and survives the agent crashing. Tradeoff: latency (poll interval) and API rate limits — though `gh pr list --json` batches cheaply ([gh pr status][23]).
- **State inside the agent → push via hooks (self-report).** "Running / idle / blocked / what tool it's on / last message" are only knowable from inside the session. Hooks (especially `Stop`, `Notification`, `PreToolUse`) push these in real time, optionally over the `http` hook type ([Hooks][15]). Tradeoff: if the agent dies hard, you stop getting events — so pair hooks with a staleness watchdog on the transcript file ([Observability][17]).

The tools bear this out: Baton and sortie **poll** the issue tracker; Composio **polls/reacts to** CI and review comments; the observability stacks and hcom are **push/event-driven** from hooks; gnap stores status **in git** as a shared artifact ([Augment Code][1], [awesome-agent-orchestrators][13]). Pure self-report (trusting the agent to update a status field) is the least reliable and the least used — agents forget, stall, or lie about being done, which is exactly why the `Stop` hook (a deterministic event, not an agent claim) is the preferred completion signal.

**Recommended collection model for your dashboard:** one background poller (every ~15–30s: `gh pr status --json reviewDecision,...`, `git worktree list`, port probes) writing to a small store, plus a tiny HTTP endpoint receiving Claude Code `http` hooks for live session status, plus a watchdog flagging sessions whose transcript hasn't advanced. Cards render from the store; "open frontend" links the detected port, "review code" links the PR URL, and "message agent" either `tmux send-keys` (interactive) or `claude --resume <session_id>` (headless).

---

## Sources

- [9 Open-Source Agent Orchestrators for AI Coding (2026) — Augment Code][1]
- [Best Tools for Managing Parallel AI Coding Agents in 2026 — Nimbalyst][2]
- [Claude Squad — github.com/smtg-ai/claude-squad][3]
- [Crystal — github.com/stravu/crystal][4]
- [Vibe Kanban — github.com/BloopAI/vibe-kanban][5]
- [Microsoft Conductor — github.com/microsoft/conductor][6]
- [Composio Agent Orchestrator — github.com/ComposioHQ/agent-orchestrator][7]
- [Emdash — github.com/generalaction/emdash][8]
- [Baton — github.com/mraza007/baton][9]
- [LLM Codegen go Brrr (uzi origin) — dev.to/skeptrune][10]
- [ccswarm — github.com/nwiizo/ccswarm][11]
- [Orchestrate teams of Claude Code sessions — Claude Code Docs][12]
- [awesome-agent-orchestrators — github.com/andyrewlee][13]
- [muxtree — dev.to/b-d055][14]
- [Hooks reference — Claude Code Docs][15]
- [Claude Code Hooks complete guide — claudefa.st][16]
- [I Built my own Observability for Claude Code — doneyli.substack.com][17]
- [sortie — github.com/sortie-ai/sortie][18]
- [hcom — github.com/aannoo/hcom][19]
- [gnap — github.com/farol-team/gnap][20]
- [swarm-protocol — github.com/phuryn/swarm-protocol][21]
- [claude-swarm — github.com/parruda/claude-swarm][22]
- [gh pr status — GitHub CLI manual][23]
- [gh-pr-review extension — github.com/agynio/gh-pr-review][24]
- [What Are Kanban Boards? — Interaction Design Foundation][25]
- [8 Kanban Board Best Practices — Gmelius][26]

[1]: https://www.augmentcode.com/tools/open-source-agent-orchestrators
[2]: https://nimbalyst.com/blog/best-agent-management-tools-2026/
[3]: https://github.com/smtg-ai/claude-squad
[4]: https://github.com/stravu/crystal
[5]: https://github.com/BloopAI/vibe-kanban
[6]: https://github.com/microsoft/conductor
[7]: https://github.com/ComposioHQ/agent-orchestrator
[8]: https://github.com/generalaction/emdash
[9]: https://github.com/mraza007/baton
[10]: https://dev.to/skeptrune/llm-codegen-go-brrr-parallelization-with-git-worktrees-and-tmux-2gop
[11]: https://github.com/nwiizo/ccswarm
[12]: https://code.claude.com/docs/en/agent-teams
[13]: https://github.com/andyrewlee/awesome-agent-orchestrators
[14]: https://dev.to/b-d055/introducing-muxtree-dead-simple-worktree-tmux-sessions-for-ai-coding-2kf2
[15]: https://code.claude.com/docs/en/hooks
[16]: https://claudefa.st/blog/tools/hooks/hooks-guide
[17]: https://doneyli.substack.com/p/i-built-my-own-observability-for
[18]: https://github.com/sortie-ai/sortie
[19]: https://github.com/aannoo/hcom
[20]: https://github.com/farol-team/gnap
[21]: https://github.com/phuryn/swarm-protocol
[22]: https://github.com/parruda/claude-swarm
[23]: https://cli.github.com/manual/gh_pr_status
[24]: https://github.com/agynio/gh-pr-review
[25]: https://ixdf.org/literature/topics/kanban-boards
[26]: https://gmelius.com/blog/kanban-board-strategy-guide
