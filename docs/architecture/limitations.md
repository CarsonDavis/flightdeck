# Known limitations & sharp edges

A candid inventory for a reviewer trying to find bugs. Items are grouped by how load-bearing they are. Where a doc/comment and the code disagree, the **code's** behavior is documented and the discrepancy noted here.

## Genuine bugs / correctness risks

### `WorkItem.updatedAt` is declared but never set
`types.ts` declares `updatedAt?: string` on `WorkItem` (and the frontend mirror does too), but **nothing in `correlate.ts` ever assigns it**. `fetchIssues` even requests `updatedAt` from `gh`, and `parseGhIssues` drops it. So the field is permanently `undefined`. Either dead, or an unfinished feature (timeline/recency). Not currently consumed by the UI, so harmless today — but misleading to a reader.

### Issue ↔ PR / issue ↔ worktree never join
An issue becomes its own item keyed `issue-<number>`; a worktree/PR for the same work keys by **branch**. There is **no signal** that links them, so a single piece of work that has *both* a posted issue *and* an open PR shows as **two cards**: one stuck at `posted` (the issue) and one at `pr_out`/`review_activity` (the PR/worktree). The only issue-linking that exists is draft→issue (front-matter `issue: N` or title match). `ROADMAP.md` lists issue↔PR linking as a future item and notes there's "no reliable signal today" (would need `Closes #N` parsing). This is a known, intended gap — but it means the board can double-count active work.

### Draft→issue title fallback can mis-collapse
The draft dedup falls back to a **normalized exact-title match** when there's no front-matter `issue:`. Two unrelated drafts/issues that happen to share a normalized title would collapse incorrectly, and a draft whose title was lightly edited after posting would *fail* to collapse (showing both a `drafting`/`posted` draft card and the issue card). The front-matter path is reliable; the title fallback is best-effort.

### Single global `list.sh` vs multi-repo aspiration
`liveDeps` maps most collectors over `config.repos` and `.flat()`s — so it's structurally multi-repo. But `deployments` calls **one** `fetchDeployments` against a **single hardcoded** `config.deploymentListScript` (the MMGIS skill). If `config.repos` ever grows beyond MMGIS, deployments would still only reflect MMGIS, and a deployment dir basename from another repo could in principle collide with an MMGIS worktree basename and mis-attach. `ROADMAP.md` calls out making the deploy collector per-project as future work.

### Deployment ↔ worktree match is basename-only
Correlation matches `path.basename(worktree.dir) === dep.dir`. Two worktrees in different parent dirs with the **same basename** would both match the same deployment (the first found via `.find` wins; the deployment attaches to one arbitrarily). Unlikely with the current naming scheme, but it's a basename collision waiting to happen.

## Sharp edges (work as designed, but surprising)

### The scan cache is unbounded
`scanCache` in `agents.ts` is a module-level `Map` keyed by transcript file path, never evicted. Over a long-lived process it grows with the number of distinct transcript files ever seen. For a personal tool this is negligible, but it's an unbounded structure in a long-running daemon.

### Resume can collide with a live session
The Modal only offers `Resume ▸` on sessions marked `resumable` (not `running`), which avoids the obvious footgun. But `running`/`resumable` is decided once per snapshot (up to ~8s stale) from `claude agents --json`. A session that *just* went live between polls could still be offered as resumable; resuming it spawns a second `claude` on the same transcript. The `agent-interaction-spike.md` doc acknowledges this concurrency caveat.

### Two 8s clocks, ~16s worst-case staleness
The backend polls every 8s and the SPA re-fetches every 8s, on independent timers. Worst case a change takes up to ~16s to appear in the UI. Fine for the use case; just not "real-time" despite the design doc's aspiration toward hook-pushed live status (not yet implemented — see below).

### Manually-synced types and stage order
`web/src/types.ts` mirrors `server/src/types.ts` by hand, and the stage `ORDER` (server) / `COLUMNS` (board) arrays are duplicated. Nothing enforces they stay identical; drift would silently misplace badges/columns. Flagged in the file's own comment.

### `gh pr list --limit 200` bounds history
Merged/closed PR linking only sees the most recent 200 PRs per repo. Older merged work would lose its clickable PR link (it'd still be marked merged via `git branch --merged` if the branch is a local ancestor).

### Attention is PR-only
`deriveAttention` reads **only** the PR. A blocked/waiting **agent session** never raises an attention flag — the design doc's "needs me" story for blocked agents depends on Claude Code hooks that aren't wired yet (see below). So "needs my attention" today means strictly PR review/CI state.

### Allowlist is exact-match
The terminal's `allowedDirs` requires an **exact** dir match. A session whose `cwd` is a *subdirectory* of a worktree (the spike doc mentions sessions launched from a subdir) would still be allowed *only* if that exact subdir cwd is itself in the cache (it would be, since it's an observed session cwd) — but you can't open a terminal in an arbitrary subdir of a known worktree. This is conservative-by-design, not a bug, but worth knowing if subdir launches ever misbehave.

## Doc ↔ code discrepancies

### "Hybrid push + poll" is poll-only today
`README.md` and `docs/design.md` describe a hybrid model where Claude Code **hooks** push live `Stop`/`Notification`/`SessionStart` events to a `POST /hooks` endpoint for instant busy/idle/blocked status, plus a transcript-staleness watchdog for stuck agents. **None of this exists in the code.** There is no `/hooks` route, no watchdog, and `claude agents --json` is the *only* liveness signal (a session is `running` purely because it appears there). The design docs clearly mark this as a *later* milestone, so it's planned-not-built rather than a contradiction — but the README's present-tense "receive pushed hook events" overstates the current build. Session status is therefore binary (`running`/`resumable`) with no `idle`/`blocked` distinction, despite `claude agents` exposing an `idle`/`busy` status that the code reads but discards (`parseAgents` hardcodes `status: 'running'`).

### "Color encodes attention" stage palette
`design.md §4` describes a red/amber/green/grey attention color scheme. The implemented `Badge` uses a per-**stage** class (`badge-<stage>`) and a separate `card-attn` class for attention; the semantic color mapping in the doc is a design intent realized via CSS, not logic — verify the actual palette in `web/src/styles.css` if the colors matter.

### `STATUS.md` retirement
`design.md` says per-draft stage moved into YAML front matter and `STATUS.md` is "derived/retired". The code matches: `readDrafts` explicitly skips `status.md` (case-insensitive). Consistent — noted here only because the old prototype file may still exist on disk and is intentionally ignored.

## Things a reviewer should be skeptical of

- **`reviewDecision` semantics.** `review_activity` badge fires on `CHANGES_REQUESTED` *or* `APPROVED`. An approved-and-ready PR therefore shows in the **Review** column (furthest badge) *and* raises the `pr_approved_ready` attention flag, so it's promoted to the lane and pulled out of the column — confirm that's the intended placement.
- **Non-`mine` PRs and attention.** `review_requested_from_me` is the only flag that fires on a PR I didn't author. Merged/closed PRs linked from `allPrs` have `mine=false` and empty review fields, so they correctly raise nothing — but double-check that a *needs-review* PR that's also merged-linked can't get its rich data overwritten by the light record (it can't: linking only fills `w.pr` when `!w.pr`).
- **Empty-stdout parsing.** Every `parse*` tolerates empty/`'[]'`/`'{}'` input, so a `!ok` shell-out (returning `''`) degrades cleanly. Worth spot-checking any new parser preserves this.
