# Known limitations & sharp edges

A candid inventory for a reviewer trying to find bugs. Items are grouped by how load-bearing they are. Where a doc/comment and the code disagree, the **code's** behavior is documented and the discrepancy noted here.

## Genuine bugs / correctness risks

### Issue ↔ PR linking: native field + body-keyword fallback
An open PR is joined to the issue it closes from **two** sources, unioned into `PrInfo.linkedIssues`:
1. **GitHub's native link** — `closingIssuesReferences(userLinkedOnly:false)` read via GraphQL (`fetchClosingRefs`). This is the authoritative "Development"-panel link and is read first.
2. **Body keyword** — `Closes/Fixes/Resolves #N` parsed from the PR body (`parseClosingIssues`), as a fallback.

The issue then collapses onto the PR's card (both links, PR column) instead of rendering a second `posted` card. Why both sources are needed and the residual sharp edges:
- **The native link cannot be set via API.** Per GitHub community discussion #155339 there is *no* mutation to link an existing PR to an issue (the UI "Development" panel uses an internal endpoint; `createLinkedBranch` only makes new branches). So the only code-driven way to populate the link is the closing keyword in the PR body.
- **Closing keywords only register natively on default-base PRs.** GitHub silently ignores `Closes #N` when the PR's base is *not* the default branch (verified on this repo). That's exactly why the body-keyword fallback exists: stacked PRs (base = another feature branch) never get a native `closingIssuesReferences`, but the dashboard still collapses them from the body text.
- Linking is open-PR→issue only. A merged PR's issue is already closed (not fetched), so no collapse is needed there.
- Fuzzy *title* matching is deliberately not used for PR↔issue. The one name-based join is the **documented** `feature/NNN-slug` branch convention (`issueNumFromBranch`), which is structured, not fuzzy: it requires a `feature|feat|fix|hotfix` prefix + numeric segment and only links when issue NNN exists, so it won't mis-link `lean/pr-01-…` or invent a link.

There is also a **branch↔issue** join, in two forms: the native `branchIssues` (from `issue.linkedBranches`, created by `gh issue develop` — most robust, predates any PR, stacked-proof) and the `feature/NNN-slug` fallback above (catches branches made the old way). The native link can only be *created*, not retrofitted (no API to link an existing branch); the convention fallback covers existing branches.

### A brand-new branch with no commits shows as `merged`
`mergedBranches` comes from `git branch --merged <default>`, which returns any branch whose tip is an ancestor of the default branch — **including a freshly-created branch that has no commits yet** (its tip *is* the default-branch HEAD). So a just-created worktree (e.g. via `gh issue develop`) briefly shows stage `merged`/"done" until its first commit diverges from the trunk. Verified live during the branch-link test. Low impact in practice (the first commit fixes it), but misleading at the very start of work. A cleaner rule would trust PR `MERGED` state for merged-detection and drop the local `git branch --merged` heuristic (which mostly only adds this false positive, since squash-merges aren't ancestors anyway and are already caught by PR state).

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
