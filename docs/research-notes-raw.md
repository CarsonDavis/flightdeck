# Multi-Agent Coding Dashboard Landscape - Research Background

**Date:** 2026-06-24
**Topic:** Tools, dashboards, and approaches for managing multiple parallel AI coding agents and git worktrees — orchestration/monitoring of many simultaneous Claude Code (and similar CLI agent) sessions, each in its own worktree, working different GitHub issues/PRs. Focus on stage-tracking dashboards, worktree/port/PR-status surfacing, live agent communication, kanban UX, and data-gathering approaches.

## Sources

[1]: https://www.augmentcode.com/tools/open-source-agent-orchestrators "9 Open-Source Agent Orchestrators for AI Coding (2026) - Augment Code"
[2]: https://nimbalyst.com/blog/best-agent-management-tools-2026/ "Best Tools for Managing Parallel AI Coding Agents in 2026 - Nimbalyst"
[3]: https://github.com/smtg-ai/claude-squad "Claude Squad GitHub"
[4]: https://github.com/stravu/crystal "Crystal GitHub (stravu/crystal)"
[5]: https://github.com/BloopAI/vibe-kanban "Vibe Kanban GitHub"
[6]: https://github.com/microsoft/conductor "Microsoft Conductor GitHub"
[7]: https://github.com/ComposioHQ/agent-orchestrator "Composio Agent Orchestrator GitHub"
[8]: https://github.com/generalaction/emdash "Emdash GitHub"
[9]: https://github.com/mraza007/baton "Baton GitHub"
[10]: https://dev.to/skeptrune/llm-codegen-go-brrr-parallelization-with-git-worktrees-and-tmux-2gop "LLM Codegen go Brrr – Parallelization with Git Worktrees and Tmux (uzi origin)"
[11]: https://github.com/nwiizo/ccswarm "ccswarm GitHub (multi-agent Claude Code with worktree isolation)"
[12]: https://code.claude.com/docs/en/agent-teams "Orchestrate teams of Claude Code sessions - Claude Code Docs"
[13]: https://github.com/andyrewlee/awesome-agent-orchestrators "awesome-agent-orchestrators list"
[14]: https://dev.to/b-d055/introducing-muxtree-dead-simple-worktree-tmux-sessions-for-ai-coding-2kf2 "muxtree - worktree + tmux sessions for AI coding"
[15]: https://code.claude.com/docs/en/hooks "Hooks reference - Claude Code Docs"
[16]: https://claudefa.st/blog/tools/hooks/hooks-guide "Claude Code Hooks: Complete Guide to All 12 Lifecycle Events"
[17]: https://doneyli.substack.com/p/i-built-my-own-observability-for "I Built my own Observability for Claude Code — Here's Why and How"
[18]: https://github.com/sortie-ai/sortie "sortie - issue tracker tickets into autonomous coding agent sessions"
[19]: https://github.com/aannoo/hcom "hcom - hook your AI coding agents together so they can message/watch/spawn"
[20]: https://github.com/farol-team/gnap "gnap - shared git repo as persistent task board (todo/doing/done)"
[21]: https://github.com/phuryn/swarm-protocol "swarm-protocol - inter-agent coordination via MCP server"
[22]: https://github.com/parruda/claude-swarm "claude-swarm (Ruby) - tree of connected Claude Code agents via MCP"
[23]: https://cli.github.com/manual/gh_pr_status "gh pr status - GitHub CLI manual"
[24]: https://github.com/agynio/gh-pr-review "gh-pr-review - gh extension for inline PR review threads, LLM-ready"
[25]: https://ixdf.org/literature/topics/kanban-boards "What Are Kanban Boards? - Interaction Design Foundation"
[26]: https://gmelius.com/blog/kanban-board-strategy-guide "8 Kanban Board Best Practices - Gmelius"

<!-- Add new sources here as you find them. Number sequentially. -->

## Research Log

---

### Search: "Claude Squad Conductor Crystal Vibe Kanban manage multiple AI coding agents git worktrees"

Two roundup articles (Augment Code, Nimbalyst) cataloged ~15 distinct tools. Detailed per-tool findings below.

**Composio Agent Orchestrator** ([Augment Code][1])
- MIT, repo `ComposioHQ/agent-orchestrator`. Web dashboard at localhost:3000 with **Kanban-style view**.
- Isolation = git worktrees + tmux session per agent. UI = web dashboard + CLI.
- **Autonomous PR handling**: CI failure detection and retry, agent crash recovery, responds to review comments, manages PR lifecycle. This is the closest to the user's "PR open / reviews awaiting response" stages.

**Emdash (YC W26)** ([Augment Code][1])
- Apache-2.0, repo `generalaction/emdash`. Electron desktop app. Supports ~22 CLI providers.
- **Task intake from Linear, GitHub, or Jira.** PR creation from within the interface. Inline diff inspection.
- **Port collision handling via `$EMDASH_PORT` injection** + setup/teardown scripts — directly relevant to the user's "dev server running on a port" stage. Remote SSH support.
- Isolation = git worktrees locally or over SSH.

**Baton (mraza007)** ([Augment Code][1])
- Repo `mraza007/baton`. CLI-only, color-coded terminal logging.
- **Polls GitHub Issues** and runs an agent per issue in an isolated worktree. Single `WORKFLOW.md` config, Jinja2 prompt templates, concurrency control. Issue-driven model matches the user's "assigned & being worked" stage.

**Conductor (3 projects share the name)** ([Augment Code][1], [Nimbalyst][2])
- **Microsoft Conductor**: MIT, `microsoft/conductor`, v0.1.1. YAML parallel groups, GitHub Copilot SDK integration, Anthropic Agents SDK support. CLI + web dashboard.
- **conductor.build** (the Mac app): runs multiple Claude Code + Codex agents in parallel, each in own git worktree, visual dashboard + diff-first review UI. Strong diff viewer + PR flow. UX = sidebar + detail pane + diff review. (Open-source status not confirmed — likely closed/freemium Mac app.)

**Bernstein** ([Augment Code][1])
- Apache-2.0, `chernistry/bernstein`. Planning-to-merge pipeline, deterministic scheduling, "zero LLM tokens on coordination," local HTTP task server, automatic quality gates, pre-merge verification. Web view for task-graph inspection. Worktree per agent.

**Claude Squad** ([Augment Code][1], [Nimbalyst][2])
- AGPL-3.0, `smtg-ai/claude-squad`. TUI, terminal-first. Git worktrees + tmux. Vim-style nav. Launches 6 sessions in <5s. Manual review before pushing. Status = TUI keybindings showing session state (create/navigate/delete/stage).

**Nimbalyst (Crystal successor)** ([Augment Code][1], [Nimbalyst][2])
- Crystal (`stravu/crystal`) was an Electron app for parallel Claude Code sessions in worktrees; deprecated, redirects to nimbalyst.com. MIT (desktop + iOS).
- Nimbalyst extends it: interactive markdown editing, mockup support, Excalidraw integration, **native iOS app** for "reviewing diffs, resume sessions, and monitor long-running work" — i.e. remote monitoring of running agents. Board-based sessions with linked files/sessions.

**Vibe Kanban** ([Augment Code][1], [Nimbalyst][2])
- Apache-2.0, `BloopAI/vibe-kanban`. Web Kanban (To Do / In Progress / Review / Done). **MCP-driven card creation for task decomposition.** Built-in browser preview + devtools. Multi-harness. PR creation from interface. Diffs reviewed in-interface. Mobile-browser usable. **Bloop shut down ~April 2026; now community-maintained.**

**Agent Kanban** ([Augment Code][1])
- Elastic License 2.0, `appsoftwareltd/vscode-agent-kanban`. VS Code extension using Copilot Chat as agent. Markdown-backed task files in `.agentkanban/`. `AGENTS.md` sentinel for context injection, `@kanban` chat participant. Optional worktrees per task.

**Other tools named by Nimbalyst** ([Nimbalyst][2]): Superset (desktop IDE + MCP server + remote host, worktree mgmt, diff viewer), Paneflow (MIT, GPU-rendered panes, branch/session-aware), Sculptor (container-based isolation, "pairing mode" for live interaction), Mux (AGPL-3.0, local/remote execution, browser UI for remote monitoring), Opcode (AGPL-3.0, Claude Code GUI, background agents), and DIY tmux + session-manager scripts.

**Follow-up questions:**
- Need GitHub repos/links + concrete status-tracking mechanics for: Crystal, conductor.build, Sculptor, Mux, Opcode, uzi, claude-swarm.
- How do these surface dev-server ports as clickable links? (Emdash `$EMDASH_PORT` is one model.)
- Live agent communication: how do Claude Code sessions get observed/driven (session files, hooks, SDK, tmux attach)?
- Kanban UX patterns — glanceable vs cluttered.
- Data gathering: polling/scraping vs agent self-reporting.

---

### Search: "uzi claude-swarm tmux orchestrator multiple coding agents git worktree GitHub"

**uzi** ([LLM Codegen go Brrr — skeptrune/Devin Lozano][10])
- Origin is the "LLM Codegen go Brrr" article. uzi is a **lightweight CLI that wraps tmux + git worktrees** to abstract repetitive multi-agent management. Sticks close to unix tools (xargs/grep/awk).
- Command model is the interesting part for a dashboard:
  - `uzi start --agents claude:3,codex:2 --prompt "..."` — spawn N agents each in own worktree.
  - `uzi exec --all -- yarn dev` — **run a dev command across all agent worktrees** (relevant to "dev server on a port").
  - `uzi broadcast -- "Refine the previous response..."` — **send a follow-up prompt to all active running agents** (this is exactly the "talk to a running agent" stretch goal; it works by typing into the tmux pane).
  - `uzi checkpoint --agent claude-1 --message "..."` — rebase + commit that agent's worktree.
  - `uzi kill --agent codex-2` — tear down tmux session + optionally worktree.
- Takeaway: the "talk to a running agent" pattern is implemented by **sending keystrokes into the agent's tmux pane** (`tmux send-keys`). No special SDK needed.

**Crystal** ([Crystal GitHub][4]) — confirmed: deprecated Feb 2026, MIT, TypeScript 96.8%, 3.1k stars / 194 forks. Desktop app to "run multiple Codex and Claude Code AI sessions in parallel git worktrees; test, compare approaches." Replaced by Nimbalyst.

**ccswarm (nwiizo)** ([ccswarm GitHub][11]) — Rust multi-agent orchestration using Claude Code with git-worktree isolation and specialized AI agents for collaborative dev. (Distinct from claude-swarm.)

**Claude Code native: "agent teams"** ([Claude Code Docs][12]) — Anthropic ships first-party docs on orchestrating teams of Claude Code sessions. Native session/observe primitives (relevant: `TeammateIdle` hook event surfaced below).

**muxtree** ([muxtree DEV post][14]) — "dead-simple worktree + tmux sessions for AI coding" — another minimal DIY-style wrapper. Confirms the tmux+worktree pattern is the dominant DIY substrate.

**Follow-up questions:**
- Read awesome-agent-orchestrators list for anything missed.
- Confirm what claude-swarm (the Ruby `parruda/claude-swarm`) actually is vs ccswarm.
- Read Claude Code agent-teams docs + how to observe/drive sessions programmatically (session JSONL, hooks, headless SDK, `tmux send-keys`).
- Need concrete data-gathering mechanics: how Conductor/Vibe Kanban/Crystal detect "agent finished / waiting / running."

---

### Search: "Claude Code observe running session programmatically hooks JSONL session file detect agent waiting idle status"

This is the core technical answer for the user's "live agent status" and "talk to a running agent" goals. Claude Code exposes **hooks** as the primary observability surface.

**Hook I/O model** ([Claude Code Docs - Hooks][15], [claudefast hooks guide][16])
- Hook scripts communicate via stdin/stdout JSON. Each hook event delivers JSON containing `event` name, `session_id`, `cwd`, **`transcript_path`**, and event-specific fields.
- `transcript_path` points at the session's JSONL transcript, e.g. `/Users/.../.claude/projects/<project>/<session>.jsonl`. **A dashboard can tail this file to render the live conversation / latest agent message.** Read pattern: `fs.readFileSync(transcript_path).split('\n')` then JSON.parse each line.
- Hooks support multiple delivery `type`s including `command` (shell script) and **`http`** (POST event JSON to a URL with timeout). **The `http` hook type means a dashboard can receive Claude Code events directly via webhook — no scraping needed.**

**Hook events useful for stage/status detection** ([Claude Code Docs - Hooks][15], [claudefast hooks guide][16])
- `SessionStart` (source: startup/resume/clear/compact, includes `model`) / `SessionEnd` — bracket a session's lifetime ("agent started / done").
- `UserPromptSubmit` (includes `prompt`) — a prompt was sent.
- `PreToolUse` / `PostToolUse` / `PostToolUseFailure` / `PostToolBatch` — fire around every tool call; `PreToolUse` carries `tool_name` + `tool_input` (e.g. "running `npm test`"). Lets the dashboard show "currently editing X / running tests."
- **`Stop`** — fires when Claude finishes responding; carries **`last_assistant_message`**. **`SubagentStop`** likewise. Cleanest "agent idle / awaiting input" signal + free one-line status. `Stop` can also `decision: "block"` to keep Claude going.
- `Notification` — carries `notification_type` matcher values: **`permission_prompt`**, **`idle_prompt`**, `auth_success`, `elicitation_dialog`, etc. `idle_prompt` and `permission_prompt` map exactly to "agent is blocked / waiting on you."
- **`TeammateIdle`** — fires when an agent-team teammate is about to go idle. **`TaskCreated` / `TaskCompleted`** — task lifecycle.
- **`WorktreeCreate` / `WorktreeRemove`** — fire when Claude Code creates/removes a worktree. **A dashboard can track worktree lifecycle natively from these events.**
- `FileChanged`, `CwdChanged`, `ConfigChange`, `PreCompact`/`PostCompact`, `PermissionRequest`/`PermissionDenied` round out the set (~30 events total in 2026).

**Common JSON fields on every hook**: `session_id`, `transcript_path`, `cwd`, `permission_mode`, `hook_event_name`, optional `agent_id` / `agent_type` (subagent context), `effort.level`.

**Recommended dashboard wiring** ([Claude Code Docs - Hooks][15]): SessionStart → log start; Stop → log turn completion + `last_assistant_message`; SessionEnd → log conclusion; Notification/FileChanged → specific events. Each can POST to `https://api.example.com/...` via the `http` hook type. "This enables real-time dashboards, audit logs, and analytics."

**Real-world architecture** ([I Built my own Observability for Claude Code][17])
- Author built a Claude Code observability stack using a **Stop hook** (`langfuse_hook.py`) that runs after each assistant response and parses the local transcript in `~/.claude/projects/<project-dir>/`.
- **Incremental processing via a state file** tracking the last processed line per session → only new messages handled (de-dup). Same trick gives "is it still advancing?" idle detection.
- Stores to a Docker stack (PostgreSQL + ClickHouse + Redis + MinIO + Langfuse web at localhost:3050). Traces are hierarchical: turn = root span, tool calls = child spans.
- **Offline resilience**: if the sink is unreachable, queue to `~/.claude/state/pending_traces.jsonl` and drain on reconnect.
- Caveat: this design captures events only when Claude *responds* — it does **not** by itself detect idle/waiting in real time. For that you need the `Notification`/`idle_prompt`/`Stop` events or active polling of transcript mtime/turn count.

**Two ways to "talk to a running agent":**
1. **tmux `send-keys`** into the agent's pane (uzi `broadcast`, Claude Squad) — works with the interactive CLI, no API.
2. **Headless / SDK / `claude --resume <session_id> -p "..."`** — drive the session by `session_id` programmatically (SDK / headless path). The SDK also exposes in-process `options.hooks` callbacks.

**More orchestrators from awesome-agent-orchestrators** ([awesome-agent-orchestrators][13])
- **sortie** (`sortie-ai/sortie`) — "turns issue tracker tickets into autonomous coding agent sessions." Issue→session pipeline (stages 2→3).
- **hcom** (`aannoo/hcom`) — "hook your AI coding agents together so they can message, watch, and spawn each other." Inter-agent messaging built on hooks.
- **gnap** (`farol-team/gnap`) — uses a **shared git repo as a persistent task board (todo/doing/done)**. Status lives in git; dashboard just reads it.
- **swarm-protocol** (`phuryn/swarm-protocol`) — inter-agent coordination via an MCP server.
- Curator note: **most of these tools do NOT do real-time GitHub PR/issue status, dev-server port tracking, or interactive conversation with running agents** — confirming the user's dashboard fills a real gap.

**Follow-up questions:**
- Confirm claude-swarm (Ruby `parruda/claude-swarm`) identity.
- Patterns for surfacing GitHub PR/review status (gh CLI vs GitHub API/GraphQL vs webhooks). How to detect "review left, awaiting response"?
- Kanban/dashboard UX: glanceable vs cluttered.

---

### Search: "gh CLI detect PR review state changes requested awaiting review GraphQL reviewDecision dashboard polling" + "claude-swarm parruda"

**Detecting PR/review status with the GitHub CLI** ([gh pr status][23])
- `gh pr status` groups PRs into three buckets: **current branch**, **PRs you created**, and **PRs requesting your review** — i.e. it natively answers "what's awaiting me" vs "what I'm waiting on others for."
- `--json` exposes: **`reviewDecision`** (values: `APPROVED`, `CHANGES_REQUESTED`, `REVIEW_REQUIRED`), `reviewRequests`, `latestReviews`, `statusCheckRollup`, `mergeStateStatus`, `mergeable`, `state`, `number`, `title`, `updatedAt`, `commits`, `additions`/`deletions`.
- Map to the user's stages: PR open = a PR exists for the branch; **"reviews left by others awaiting response"** = `reviewDecision == CHANGES_REQUESTED` (or `latestReviews` newer than the user's last push); CI status from `statusCheckRollup`.
- `gh pr list --json reviewDecision` does the same across many PRs in one call — cheap to poll on an interval.

**gh-pr-review extension** ([gh-pr-review][24])
- `agynio/gh-pr-review` is a gh extension adding **inline PR review thread support** (view/navigate/reply/resolve) with GraphQL-only ops and JSON output, explicitly "LLM-ready and ideal for automated PR review agents." Useful if the dashboard wants to surface individual review threads (not just the rollup) and let an agent respond to them. Note: plain `gh pr view --json reviews` returns only the review body+state+author, **not** line comments — hence the extension / raw GraphQL is needed for thread-level detail.

**claude-swarm** ([claude-swarm][22]) — `parruda/claude-swarm` (Ruby): launches a Claude Code session connected to a **swarm of Claude Code agents** with specialized roles, tools, and directory contexts, **communicating via MCP in a tree-like hierarchy**, topology defined in **YAML**. Delegation-oriented (lead delegates to sub-agents), not a worktree-per-issue dashboard. Now also published as `parruda/swarm` / SwarmSDK. (Note: many same-named repos exist — `affaan-m/claude-swarm` is a separate terminal-UI orchestrator; `stevegeek/claude-swarm`; `ruvnet/ruflo`.)

**Data-gathering takeaway**: PR/review and dev-server-port state are best **polled/scraped autonomously** (gh CLI / `lsof -i` / hitting the port) because they live outside the agent. Agent *internal* state (running/idle/blocked/last message) is best **pushed by the agent via hooks**. The user's dashboard naturally splits into a polling collector (git/GitHub/ports) + an event sink (Claude Code hooks).

**Follow-up questions:**
- Kanban/dashboard UX: glanceable vs cluttered (done next).

---

### Search: "kanban dashboard UX best practices glanceable status cards color coding WIP limits avoid clutter developer work items"

**Glanceability** ([IxDF Kanban Boards][25]) — a kanban board's whole job is to answer "who's doing what?" and "what's the status?" **at a glance**; surface the key column info **directly on the card** so the reader never has to open it.

**Color coding** ([Gmelius Kanban Best Practices][26], [IxDF][25]) — use color-coded cards/labels/swimlanes to encode category or hierarchy (e.g. purple = UI task, green = code task; or green=story, yellow=sub-task, purple=epic). For this dashboard: color encodes **stage** or **attention-needed** (e.g. red = review/changes-requested awaiting you, amber = agent blocked/idle, green = dev server up).

**WIP limits** ([Gmelius][26], [IxDF][25]) — cap how many cards can sit in a column to force flow and prevent overload. For a solo dev running many agents this maps to "don't have 10 agents all `blocked, awaiting input` at once" — a column count is itself a glanceable health metric.

**Avoiding clutter** ([Gmelius][26]) — resist a column for every conceivable state; map the real workflow first, keep column names clear, review regularly, and **archive completed/outdated items** so the board stays scannable. Implication for the 6-stage design: 6 columns is near the upper bound of comfortable; consider collapsing "drafting locally" + "pushed to GitHub" if they rarely diverge, and auto-archiving merged PRs.

**Swimlanes** ([Gmelius][26]) — related work (e.g. dev + QA) often shares a board via swimlanes. Could map to one swimlane per repo/project if the user spans multiple repos.

**No more follow-ups needed — sufficient coverage to write the report.**
