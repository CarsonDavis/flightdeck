# Correlation & derivation

`server/src/correlate.ts → buildWorkItems(raw: RawState): WorkItem[]` is the brain of the system. It takes the six collector outputs and joins them into one `WorkItem` per logical unit of work, then derives each item's `stage`, `badges`, and `attention`. This is the chapter to read most carefully when hunting bugs.

## Keying and joining

Items are accumulated in a `Map<string, WorkItem>` keyed by a **stable id**, via an `ensure(key)` helper that creates-or-returns the item for a key. Stability is the whole point: an item's id must not change between polls, or an open modal/selection in the SPA would vanish. Sources are merged in a fixed order:

### 1. Worktrees (the spine)

Worktrees are the backbone of active work. Each is keyed by its **branch name**, with two collision guards (`itemByDir` also records the item by absolute dir for later joins):

```ts
const taken = byBranch.get(wt.branch)?.worktree
const key = (wt.branch === '(detached)' || taken) ? `wt-${wt.dir}` : wt.branch
```

- A detached-HEAD worktree's branch is the literal `'(detached)'`; two of them would collide, so detached worktrees always key by `wt-<dir>`.
- If a branch is already claimed by another worktree (two worktrees on the same branch), the second falls back to `wt-<dir>` so it can't clobber the first.

The item's `title` is set to the branch name (later overridden by a PR/issue title if one joins).

### 2. PRs (open, rich)

Each open PR is keyed by its **`headRefName`** (branch). Keying by branch — not PR number — keeps the id stable from the moment a worktree exists through the moment its PR appears, so the card doesn't get a new id when the PR lands. Sets `w.pr` and `w.title = pr.title`.

### 3. Deployments

A deployment's `dir` is a **basename** (e.g. `MMGIS-issue-skill`). It's matched to a worktree by `path.basename(worktree.dir) === dep.dir`, then attached to that worktree's item via `itemByDir`. A deployment with no matching worktree is silently dropped.

### 4. Sessions

Sessions arrive **pre-attributed** (the `ownerDir` was computed in `agents.ts`). Each is attached to the item found via `itemByDir.get(s.ownerDir)` — i.e. to the worktree whose files it touched, *not* where it was launched. A session whose `ownerDir` isn't a current worktree is dropped. See [`session-attribution.md`](session-attribution.md).

### 5. Issues

Each open issue assigned to me becomes its own item keyed `issue-<number>`. Sets `w.issue` and `w.title`.

### 6. Drafts — with issue dedup

A draft that maps to a posted issue is the **same work** as that issue, so it must not produce a second card. For each draft, it looks for a linked issue:

```ts
const linked = (d.issueNumber ? issueByNum.get(d.issueNumber) : undefined)
  ?? issueByTitle.get(norm(d.title))
```

- **Authoritative link:** front-matter `issue: N` matched against issue numbers.
- **Fallback link:** normalized-title match (`norm` = lowercase, collapse whitespace, trim).

If linked, the draft is **skipped** (represented by the posted-issue card). Only unlinked drafts become their own `draft-<file>` items, stashing the draft's stage/body on temporary `_draftStage`/`_draftBody` fields for the derivation pass.

## Joining a branch to its issue (`gh issue develop`)

A branch created with `gh issue develop <issue> --name <branch>` is natively linked to that issue (the issue's "Development" panel), readable via GraphQL `issue.linkedBranches`. `fetchLinkedBranches` returns `branchIssues: Record<branch, IssueInfo>`. In the worktree loop, a worktree whose branch is in `branchIssues` gets that `IssueInfo` attached to its item directly. This is the most robust join: it exists **before any PR** and is **stacked-proof** (each branch → its own issue). It can't be retrofitted onto existing branches (no API to link an existing branch — see [`limitations.md`](limitations.md)).

**Fallback — the `feature/NNN-slug` branch convention.** When a worktree has no native link, `issueNumFromBranch` parses the issue number from the repo's documented branch name (`^(feature|feat|fix|hotfix)/(\d+)-`, per MMGIS `AGENTS.md`) and attaches issue NNN **only if it actually exists** in the fetched issues. This catches branches made the old way (no `gh issue develop`, no PR yet). It is convention-based, not fuzzy: it won't match `lean/pr-01-...` (prefix isn't a number) and never invents a link to a non-existent issue.

## Collapsing an issue onto its closing PR

An open PR carries `linkedIssues: number[]`, from **two unioned sources**: GitHub's native `closingIssuesReferences` (read via GraphQL `fetchClosingRefs`) and a `Closes/Fixes/Resolves #N` parse of the PR body (`parseClosingIssues`, the fallback for stacked PRs whose non-default base makes GitHub ignore the keyword).

A `claimedBy` map (issue number → work item) is then built from both link types — PR `linkedIssues` **and** worktree linked-branch issues (above). For each fetched issue:

- if some item claims it → the issue is **attached to that item** (no separate card).
- otherwise → it becomes its own `issue-<number>` item.

Net effect: an issue with an open PR (or a linked branch) renders as **one card**, showing both the issue and PR links, with a `posted` badge alongside `pr_out`/`in_progress`. Title/`git` inference is deliberately not used — only explicit native links or the explicit keyword — see [`limitations.md`](limitations.md).

## Linking merged / closed PRs by branch

Finished work should still be clickable even with no open PR. After the main join, a `prByBranch` map is built from `raw.allPrs` (the light, any-state list), choosing one PR per branch with a **MERGED-precedence rule**:

```ts
if (!cur || (cur.state !== 'MERGED' && (p.state === 'MERGED' || p.number > cur.number)))
  prByBranch.set(p.headRefName, p)
```

In words: keep a MERGED PR once you have one; otherwise prefer a MERGED candidate, else the higher-numbered one. The inline comment flags the bug this replaced — an earlier `|| p.number > cur.number` let a later, higher-numbered **OPEN** PR clobber an already-recorded MERGED one. Then, for any worktree item with **no** open PR, the branch's chosen PR is attached so the card links out.

## Deriving stage, badges, attention

After joining, a final loop computes the derived fields for every item.

### isMerged / isDefault

```ts
const isMerged = w.pr?.state === 'MERGED' || (!!w.worktree && merged.has(w.worktree.branch))
const isDefault = !!w.worktree && defaults.has(w.worktree.branch)
```

- **Merged** if GitHub says the PR merged (authoritative — catches **squash/rebase** merges where the branch tip is *not* a local ancestor of the default branch, so `git branch --merged` can't see them) **OR** the branch is a local ancestor of the default branch (catches merges that had no PR).
- **Default** if the worktree's branch is one of the repo trunks — the trunk checkout is integration, not feature work.

### Badges — `deriveBadges`

Builds a `Set<Stage>`, then returns it filtered through `ORDER` (so badges always render in pipeline order):

| Badge | Condition |
|-------|-----------|
| draft stage (`drafting`/`draft_reviewed`/`posted`) | the item carries a `_draftStage` |
| `posted` | the item has an `issue` |
| `in_progress` | has a `worktree` **AND not** merged **AND not** the default branch |
| `deployed` | `deployment.serverUp === true` (actually serving, not merely configured) |
| `pr_out` | has a PR whose `state === 'OPEN'` |
| `review_activity` | PR is OPEN **and** `reviewDecision` is `CHANGES_REQUESTED` or `APPROVED` |
| `merged` | `isMerged` |

Two special-cases worth internalizing:
- A **merged** worktree is not `in_progress` and (because its PR is MERGED, not OPEN) not `pr_out`. A merged item with a down server is also not `deployed`. The merged-worktree tests assert exactly this.
- The **default-branch checkout** never gets `in_progress` even though it's a real worktree.

### Stage — `furthest`

```ts
w.stage = furthest(w.badges.length ? w.badges : [draftStage ?? 'drafting'])
```

`furthest` reduces a stage list to the one with the highest `ORDER` index. So `stage` is the furthest badge; if an item somehow has no badges, it falls back to its draft stage, or `drafting`. Example from the tests: a PR with `CHANGES_REQUESTED` carries badges `in_progress, deployed, pr_out, review_activity` and lands `stage = review_activity` (the furthest), so it sits in the **Review** column while still showing every concurrent badge.

### Attention — `deriveAttention`

Computed **only** from the PR:

| Flag | Condition |
|------|-----------|
| `review_changes_requested` | `pr.mine && reviewDecision === 'CHANGES_REQUESTED'` |
| `review_requested_from_me` | `pr.reviewRequestedFromMe` |
| `checks_failing` | `pr.mine && checks === 'failing'` |
| `pr_approved_ready` | `pr.mine && reviewDecision === 'APPROVED' && !isDraft` |

Note `reviewRequestedFromMe` only ever comes from the rich `gh pr status` path, and a merged/closed PR linked from `allPrs` has `mine=false` and empty review data — so a linked, finished PR produces no attention flags. There is intentionally **no** `deployment_down` flag.

### body

```ts
w.body = w.issue?.body ?? w.pr?.body ?? (w as any)._draftBody
```

Issue body wins, then PR body, then draft body — the expandable detail text shown in the modal. The temporary `_draftStage`/`_draftBody` fields are deleted at the end so they never serialize.

## The ORDER array — single source of truth

```ts
const ORDER: Stage[] = ['drafting','draft_reviewed','posted','in_progress',
                        'deployed','pr_out','review_activity','merged']
```

This array governs three things at once: which badge is "furthest" (→ `stage`), the order badges render in, and (mirrored as `COLUMNS` in `Board.tsx`) the left-to-right column order. The frontend keeps its own copy; the two must stay in sync manually.
