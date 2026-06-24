# Work Dashboard — Implementation Approaches & Tradeoffs

> Working/scoping doc (local-only, not committed). Lays out the real decisions
> and their tradeoffs so you can choose deliberately. Companion:
> `2026-06-24-problem-and-features.md`.

There are **three independent decisions**. They compose — you pick one from each:

1. **How data gets in** (gathering mechanism)
2. **What the thing is** (form factor / where it runs)
3. **The agent stretch goals** (status + talk-to-agent) — feasibility

---

## Decision 1 — How does data get into the dashboard?

This is the question you flagged as the one you most want help reasoning about.
Three options.

### A. Autonomous gathering (dashboard polls reality) — **recommended**

A small script/server runs `git worktree list`, `gh ...`, and the deployment
skill's `list.sh` on a timer, derives every card's state, and refreshes the UI.
Nothing is "told" to the dashboard; it observes.

- ✅ **Zero maintenance, never stale** — survives you forgetting, survives agents
  not cooperating. This is why STATUS.md rotted and this wouldn't.
- ✅ **Truth, not claims** — "deployed" means the port answered; "PR approved"
  means GitHub says so.
- ✅ **Works for every Must/Should feature** — all computable from `gh`/`git`/`list.sh`.
- ✅ **No change to your agents or workflow** — it's a pure observer.
- ⚠️ Can't capture *intent/narrative* ("I'm halfway through refactoring X,
  blocked on Y") — reality only shows commits, ports, PR state.
- ⚠️ Polling cost (mild) — `gh` calls are rate-limited; cache + sensible interval.

### B. Agent self-report (agents write status into the dashboard)

Each agent is instructed (via CLAUDE.md / a hook) to write its status to a known
file — e.g. a per-worktree `.dashboard.json` or appending to a shared store. The
dashboard just renders what agents wrote.

- ✅ **Captures narrative/intent** an observer can't — "what am I doing, what's
  blocking me." This is real value for the agent-status feature.
- ✅ Natural fit for the *stretch* "status report on the card" goal.
- ❌ **Rots the instant an agent forgets, dies, or you run a non-agent task.**
  Same failure mode that killed STATUS.md, now distributed across 20 agents.
- ❌ Couples your core board to agent compliance — fragile for Must-have data.
- ❌ Every agent must be instructed and must obey; drift is guaranteed at scale.

### C. Hybrid (observe facts, accept reports for narrative) — **the likely real answer**

Autonomous polling owns all the **objective** state (stages, ports, PR/review,
worktrees, CI). Agents *optionally* contribute a **narrative status** (a short
"current focus / blocked on" string) that decorates the card when present and is
simply absent when not. The board is fully useful with zero agent cooperation;
agent reports are a bonus layer, never a dependency.

- ✅ Best of both: robust core + rich narrative when available.
- ✅ Degrades gracefully — no agent report just means no status blurb.
- ⚠️ Two code paths (poller + report ingestion), slightly more to build.

**Recommendation:** Build **A** first (it delivers the whole core board), then
layer **C** in for the agent-status stretch goal. Never make the core board
depend on self-report. The research sharpens the hybrid split precisely: **poll**
for state that lives *outside* the agent (GitHub PR/review, worktrees, open
ports — robust, survives agent crashes); **receive pushed hook events** for state
*inside* the agent (running / idle / blocked). See 3a for the hook mechanism.

> Note on "put it in CLAUDE.md so every agent populates it": that is option B and
> it's the fragile path for *core* data. The right use of CLAUDE.md is narrow —
> instruct agents to write only their *narrative status* (option C's bonus
> layer), not the facts the poller can see for itself.

---

## Decision 2 — What is the dashboard? (form factor)

### A. Local web app: static frontend + tiny local backend — **recommended**

A small local server (Node/Express, or even a single-file process) exposes a
`/api/state` endpoint that runs the gathering, and serves a modern static SPA
(your "clean 2026 web standards" UI) that polls it. Open `localhost:PORT` in the
browser.

- ✅ Modern dashboard UX you asked for; trivial to make glanceable.
- ✅ A backend is **required anyway** for the talk-to-agent stretch goal (browser
  can't run `git`/`gh`/tmux directly) — this form factor is the only one that
  scales to the full vision.
- ✅ Can live in the MMGIS repo's tooling or as its own tiny project; static
  export is feasible if you ever want it, but the live features want a server.
- ⚠️ One more local process to start (mitigate: a single `npm run dashboard`).

### B. Pure static HTML reading pre-generated JSON

A cron/agent writes `state.json`; a static page renders it. No live backend.

- ✅ Dead simple, deployable anywhere, no running process.
- ❌ No live actions, **no talk-to-agent ever**, refresh only as often as the
  generator runs. Caps you below your stated vision.

### C. Terminal UI (TUI)

A rich terminal dashboard (you live in the terminal already).

- ✅ Zero browser, fast, fits a terminal-centric workflow.
- ❌ Conflicts with your explicit "modern web standards dashboard" ask; harder to
  make it as glanceable/clickable; talk-to-agent is awkward.

**Recommendation:** **A** — local SPA + thin local backend. It's the only option
that satisfies both "clean modern web dashboard" *and* the talk-to-agent stretch,
and it cleanly houses the autonomous poller from Decision 1.

---

## Decision 3 — The agent stretch goals (feasibility)

Two distinct asks, increasing difficulty. (External research agent is
investigating prior art for both; this is my initial read — verify before
committing.)

### 3a. Surface agent *status reports* on cards — **feasible, low risk**

Mechanism, refined by the research: **Claude Code hooks are the live-agent
feed**, and they're push-based, not poll-based. Hooks fire with
`session_id` / `transcript_path` / `cwd`, and there's an `http` hook type that
can **POST events directly to the dashboard backend**. The events map cleanly
onto our stages:

- `Stop` → agent went idle this turn (+ `last_assistant_message` = a free status
  blurb, no extra instruction needed).
- `Notification` (`idle_prompt` / `permission_prompt`) → **blocked / waiting on
  you** — this is the signal that powers the "needs my attention" lane.
- `WorktreeCreate` / `WorktreeRemove` → worktree lifecycle.

Critical caveat from the research: a `Stop`-only design **cannot detect a
*stuck* agent** (no event fires). Pair the hook feed with a
**transcript-staleness watchdog** — flag a session whose `.jsonl` hasn't grown in
N minutes. The earlier `.dashboard-status.json` idea still works as a fallback
for hand-written narrative, but hooks are the primary, lower-friction path.

### 3b. Resolve *which session* maps to which worktree — **feasible**

Claude Code writes per-session transcripts under
`~/.claude/projects/<encoded-cwd>/<sessionId>.jsonl`. The encoded path contains
the worktree directory, so the dashboard can map a live session → worktree by
inspecting recent transcripts / cwd. This alone solves a stated pain ("I lose
which session is on which worktree") without any chat.

### 3c. *Talk to* the live agent from the dashboard — **hardest; research spike**

The tractable path depends on how sessions are launched:

- **If agents run in tmux panes/windows** (one per worktree): the backend can
  `tmux send-keys` to inject a prompt into the live interactive session and
  `tmux capture-pane` to read the reply. This is the most realistic way to "talk
  to a *running* interactive session" and is a known pattern in multi-agent
  orchestrators. Requires standardizing on a tmux launch convention.
- **If you want programmatic sessions**: the Claude Agent SDK / headless mode
  can run a session the dashboard fully owns (spawn, stream, message). But that's
  a *different* session than your hand-launched interactive one — good for
  dashboard-initiated tasks, not for attaching to one you already started.
- **Hooks + injected-prompt files**: more brittle; likely inferior to tmux.

**Recommendation:** Treat 3a + 3b as achievable stretch goals for an early
version (high value, low risk). Treat 3c (two-way chat) as a separate spike whose
feasibility hinges on adopting a **tmux-based launch convention** for agents —
decide that consciously, because it changes how you start sessions. The research
agent's findings should inform this before we commit.

---

## Suggested build order (for discussion, not yet decided)

1. **Core read-only board** — Decision 1A + 2A. Poll `gh`/`git`/`list.sh`, render
   the stages kanban + "needs my attention" lane. Delivers ~all Must/Should value.
2. **Agent status + session mapping** — add 3a + 3b (Decision 1C narrative layer).
3. **Talk-to-agent spike** — 3c, gated on the tmux-convention decision + research.

Each step is independently useful and shippable.

## The decisions I need from you (after you read this + the research)

- **D1**: Gathering — confirm Hybrid (poll-first, optional reports)?
- **D2**: Form factor — confirm local SPA + thin backend?
- **D3**: How far this session/effort — just spec + research now (your stated
  plan), or proceed into a build plan for step 1?
- **D3c**: Are you open to a tmux launch convention for agents, if that's what
  unlocks talk-to-agent? (Don't decide yet — flag your appetite.)
