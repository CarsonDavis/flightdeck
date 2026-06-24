# Work Dashboard — Problem & Feature Scoping

> Working/scoping doc (local-only, not committed). Captures the problem, the
> stages model, and a prioritized feature catalog so we can research before
> committing to a design. Companion: `2026-06-24-implementation-approaches.md`.
> External landscape research: `../research/2026-06-24-multi-agent-dashboard-landscape.md`.

## The problem in one sentence

You run many MMGIS work items in parallel — each at a different point in a
pipeline (drafting an issue → posted to GitHub → assigned → an agent working it
in a worktree → a local deployment running on a port → a PR open → reviews to
respond to) — and **you lose track of which item is where**, especially which
Claude Code session is driving which worktree.

## Why now

This already exists as a *manual* artifact: `docs/superpowers/issues/STATUS.md`
is a hand-maintained table mapping each draft file → GitHub issue → PR → a
lifecycle status. It is correct but stale the moment anything changes, and it
covers only the issue-drafting slice — not worktrees, deployments, ports, or
reviews. The dashboard is the automated, complete, glanceable version of that
table.

## The pipeline (canonical stages)

Derived from the existing `STATUS.md` lifecycle, extended to cover the whole
flow you described:

| # | Stage | "Where the work lives" | Primary signal source |
|---|-------|------------------------|------------------------|
| 1 | **Drafting** | local `.md` in `issues/`, unreviewed | file exists; no GH link |
| 2 | **Draft reviewed** | local `.md`, reviewed/ready | STATUS / front matter |
| 3 | **Posted to GitHub** | GitHub issue, assigned to you | `gh issue` |
| 4 | **In progress** | a worktree + (maybe) a running agent | `git worktree`, branch, agent session |
| 5 | **Deployed locally** | a server on a port you can open | `list.sh` (port, server up) |
| 6 | **PR out** | a PR you can review | `gh pr` (state, draft) |
| 7 | **Review activity** | reviews left *for you* / *by you* | `gh pr` review threads |
| 8 | **Merged / done** | closed | `gh` |

A single work item can occupy several stages at once (e.g. *in progress* +
*deployed* + *PR out*). The dashboard should show the **furthest** stage plus
badges for the concurrent ones, not force one status.

## Feature catalog

Your stated wants are folded in and marked ✦. The rest are my additions from
analyzing your workflow. Prioritized Must / Should / Could so we can cut.

### Must-have (the core glanceable board)

- ✦ **One card per work item**, grouped by stage (kanban columns) — issue title,
  stage, and badges for concurrent states.
- ✦ **Live deployment link** — if a deployment is running for this item, a
  clickable URL (the `PORT+1` dashboard UI) right on the card.
- ✦ **PR link + review state** — open the PR; show review decision
  (approved / changes requested / review required) and **draft vs ready**.
- ✦ **"Reviews waiting for me"** — surface PRs where someone left review
  comments/threads you haven't responded to.
- ✦ **Drafting stage visibility** — which local issue drafts exist and whether
  each is unreviewed / reviewed / posted.
- **Worktree ↔ item mapping** — which worktree directory + branch belongs to
  this item, since you have ~20 worktrees and lose the mapping.
- **At-a-glance counts** — N drafting, N in progress, N deployed, N awaiting my
  review response. The "what should I touch next" header.

### Should-have (removes real friction)

- **"Needs my attention" lane** — a computed priority list: review responses
  owed, CI failing, PR approved & mergeable, deployment crashed. This is the
  single most useful view for a parallel workflow.
- **Per-deployment health** — server up/down, port, DB name, last seen — straight
  from `list.sh`. A crashed deployment is a common silent failure.
- **CI / checks status on the PR** — green/red, so you don't open a PR to find
  it's red.
- **Stale detector** — worktree with no commits in N days, or a deployment
  running for a branch that's already merged (cleanup candidate).
- **Quick actions** — copy the worktree path / `cd` command; open PR; open
  deployment; open the issue. Reduce "where was that again?".

### Could-have / stretch

- ✦ **Agent status reports surfaced on the card** — each agent periodically
  writes a short "what I'm doing / blocked on / done" status that shows on the
  item. (Feasibility + mechanism in the approaches doc.)
- ✦✦ **Talk to the agent from the dashboard** — click a card, send a message to
  the live Claude Code session driving that worktree, see its reply. This is the
  hardest piece; treated as an explicit research spike.
- **Session ↔ worktree resolution** — even without two-way chat, just *knowing*
  which running Claude session maps to which worktree would solve a stated pain.
- **Timeline / history** — when each item entered each stage (nice, not needed).
- **Notifications** — desktop ping when a review lands or CI goes red.

### Explicitly out of scope (YAGNI for v1)

- Multi-user / sharing — this is your personal cockpit.
- Editing issues or code from the dashboard (it links out; it isn't an IDE).
- Anything mission/MMGIS-runtime related — this is a meta/dev-ops tool that
  happens to live in the repo.

## What makes it a *dashboard*, not a doc

You were explicit: no walls of text. Principles to hold the design to:

- **Glanceable in 3 seconds**: columns/lanes by stage, color/badge encoded
  status, counts in the header. The answer to "what needs me?" is visible
  without scrolling or reading.
- **One card = one work item**, dense but scannable: title, stage, 2–4 badges,
  1–2 actions. Detail on click/expand, never inline by default.
- **Color is meaning, not decoration**: e.g. red = blocked/failing/owed,
  amber = waiting on others, green = healthy/ready, grey = idle/stale.
- **Reality over self-report where possible** — a "running" badge should mean
  the port actually answered, not that someone claimed it (see approaches doc).
- **Zero-maintenance**: if keeping it current is manual work, it rots like
  STATUS.md did. Auto-refresh is a requirement, not a nicety.

## Data sources (already available)

| Signal | Source | Notes |
|--------|--------|-------|
| Issue drafts + stage | `docs/superpowers/issues/*.md`, `STATUS.md` | drafts have no front matter today; stage lives in the table |
| GitHub issues | `gh issue list --assignee CarsonDavis` | repo is `NASA-IMPACT/MMGIS` |
| PRs, draft, review decision | `gh pr list --json …` | already proven in this session |
| Review threads / comments | `gh api .../pulls/N/reviews`, `/comments` | for "waiting on me" |
| CI / checks | `gh pr checks` / `statusCheckRollup` | green/red |
| Worktrees + branches | `git worktree list` | ~20 live |
| Deployments (port/db/up) | deployment skill `scripts/list.sh` | already derives this from reality |
| Agent sessions | `~/.claude/projects/.../*.jsonl`, hooks, tmux | stretch; see approaches doc |

**Key insight:** every Must/Should feature is computable *today* from `gh`,
`git`, and `list.sh`. No new tracking infrastructure is required for the core
board — only for the agent-status / talk-to-agent stretch goals.

## Open questions for you (to mull while research runs)

1. **Item identity** — is the *GitHub issue* the spine of a work item, with
   draft/worktree/PR/deployment hanging off it? (I think yes; some items may
   start as a worktree before an issue exists.)
2. **Scope of v1** — ship the read-only glanceable board first (stages 1–8 from
   real data), then add agent-status, then the talk-to-agent spike? Or hold for
   the full vision?
3. **Drafting-stage truth** — keep hand-maintaining stage in `STATUS.md`, or move
   per-draft stage into YAML front matter in each issue file so it's
   machine-readable and travels with the file?
