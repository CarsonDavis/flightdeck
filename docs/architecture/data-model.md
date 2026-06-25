# Data model

All types live in `server/src/types.ts`. The frontend keeps a hand-synced mirror in `web/src/types.ts` (its header notes this is "kept in sync manually for v1"). This chapter documents the server types; the mirror is identical except it omits `IssueInfo.body`-adjacent fields it doesn't use and the `RawState`/`DraftInfo` types (those never cross the wire — only `WorkItem` does, via the `Snapshot`).

## Stage

```ts
type Stage =
  | 'drafting' | 'draft_reviewed' | 'posted'
  | 'in_progress' | 'deployed' | 'pr_out' | 'review_activity' | 'merged'
```

The pipeline a work item moves through. The order above is also the **ranking order** used everywhere (`ORDER` in `correlate.ts`, `COLUMNS` in `web/src/components/Board.tsx`): later = "further along". A card's `stage` is the **furthest** stage it has reached; its `badges` are every stage it concurrently occupies.

## AttentionFlag

```ts
type AttentionFlag =
  | 'review_changes_requested'   // my PR has changes requested
  | 'review_requested_from_me'   // someone wants my review
  | 'checks_failing'             // my PR's CI is red
  | 'pr_approved_ready'          // my PR approved + not draft
```

Reasons an item is promoted into the "needs my attention" lane. The type's comment documents a deliberate omission: **deployment-down is intentionally not a flag** — deployments rest in the "down" state and start on demand, so flagging them all would be noise. (The `correlate.test.ts` suite asserts `attention` never contains a `deployment_down` value.)

## ChecksState

```ts
type ChecksState = 'passing' | 'failing' | 'pending' | 'none'
```

Derived from a PR's CI status check rollup (`github.ts → rollupToChecks`).

## PrInfo

A pull request. Two flavors are produced (see [`collectors.md`](collectors.md)): a **rich** record from `gh pr status` (full review/check data) and a **light** record from `gh pr list --state all` (used only to attach a clickable link to merged/closed work).

| Field | Meaning |
|-------|---------|
| `number` | PR number |
| `url` | Built as `https://github.com/<repo>/pull/<number>` |
| `title` | PR title |
| `isDraft` | GitHub draft flag |
| `reviewDecision` | `'' \| 'APPROVED' \| 'CHANGES_REQUESTED' \| 'REVIEW_REQUIRED'`. Empty in light records. |
| `checks` | `ChecksState`. Always `'none'` in light records. |
| `headRefName` | Branch the PR is built from — **the primary correlation key** linking PR ↔ worktree ↔ deployment. |
| `mine` | True if this came from `gh pr status`'s `createdBy` list (a PR I authored). Always `false` in light records. |
| `reviewRequestedFromMe` | True if from the `needsReview` list (someone wants my review). Always `false` in light records. |
| `state` | `'OPEN' \| 'MERGED' \| 'CLOSED'`. Trusted from `gh` rather than assumed OPEN — a just-merged PR for the current branch can surface here. |
| `body?` | PR description markdown (shown in the modal). |
| `linkedIssues` | Issue numbers parsed from `Closes/Fixes/Resolves #N` in the body; used to collapse the issue onto this PR's card. `[]` when none. |

## IssueInfo

```ts
interface IssueInfo { number: number; url: string; title: string; body?: string }
```

A GitHub issue assigned to me and open. `url` is `https://github.com/<repo>/issues/<number>`. `body` is the issue markdown.

## WorktreeInfo

```ts
interface WorktreeInfo { dir: string; branch: string }
```

A git worktree. `dir` is the absolute checkout path; `branch` is the short branch name, or the literal string `'(detached)'` for a detached HEAD. Worktrees are the **spine of active work** in correlation.

## DeploymentInfo

```ts
interface DeploymentInfo {
  dir: string; branch: string; port: number | null; db: string | null
  dbExists: boolean; serverUp: boolean; url: string | null
}
```

A local MMGIS deployment, parsed from `list.sh`.

| Field | Meaning |
|-------|---------|
| `dir` | The deployment's directory **basename** (e.g. `MMGIS-issue-skill`), not an absolute path. Correlation matches this against `path.basename(worktree.dir)`. |
| `branch` | Branch the deployment is on. |
| `port` | App port, or `null` if unset (`-` in the table). |
| `db` | Database name, or `null`. |
| `dbExists` | Parsed from the `DB?` column being `yes`. |
| `serverUp` | Parsed from the `SERVER` column being `up`. This — not mere configuration — is what makes a card "deployed". |
| `url` | Dashboard URL `http://localhost:<port+1>` (the app's UI runs on port+1), or `null` if no port. |

## SessionRef

A Claude Code session attributed to a worktree. The `cwd` vs `ownerDir` distinction is the heart of [`session-attribution.md`](session-attribution.md).

| Field | Meaning |
|-------|---------|
| `sessionId` | The session UUID (the transcript filename without `.jsonl`). |
| `cwd` | **Launch directory** — where the session was started, and therefore where `claude --resume <id>` must run. Used by the terminal. |
| `ownerDir` | **Attributed worktree** — the worktree whose files this session actually operated on, derived by scanning the transcript's `tool_use` file paths. This is what correlation attaches the session to. |
| `status` | `'running'` (it appears in `claude agents --json`) or `'resumable'` (on disk but not live). |
| `label?` | First real user message, truncated to 80 chars — a human-readable session name. |
| `lastActive?` | Transcript file mtime as an ISO string; used for recency sorting. |

## DraftInfo

```ts
interface DraftInfo {
  file: string; title: string
  stage: 'drafting' | 'draft_reviewed' | 'posted'
  issueNumber?: number
  body?: string
}
```

A local issue draft `.md`. `file` is the filename (also the dedup/id key). `title` is the first `# heading` in the body, falling back to the filename. `stage` comes from YAML front-matter `stage:` (defaulting to `drafting` if missing/invalid). `issueNumber` comes from front-matter `issue:` — the authoritative link to a posted GitHub issue. `body` is the markdown after the front matter.

## WorkItem

The unit the board renders. Produced by the correlator; the only type that crosses the wire.

| Field | Meaning |
|-------|---------|
| `id` | Stable key — issue number, else branch name, else `draft-<file>` / `wt-<dir>`. Stability matters so an open modal/selection doesn't vanish on the next poll. |
| `title` | Display title (PR/issue/draft title, or branch name). |
| `stage` | Furthest stage reached (drives which kanban column it lands in). |
| `badges` | All concurrent stages, in `ORDER` (drives the badge pills). |
| `attention` | Active `AttentionFlag`s (drives the "needs me" lane). |
| `issue?` | Linked `IssueInfo`. |
| `pr?` | Linked `PrInfo` (open PR, or a merged/closed PR linked for clickability). |
| `worktree?` | Linked `WorktreeInfo`. |
| `deployment?` | Linked `DeploymentInfo`. |
| `sessions` | `SessionRef[]` attributed to this item's worktree. |
| `body?` | Expandable detail markdown: issue body, else PR body, else draft body. |

## RawState

The bundle of all collector outputs handed to `buildWorkItems`. Not serialized.

```ts
interface RawState {
  prs: PrInfo[]; issues: IssueInfo[]; worktrees: WorktreeInfo[]
  deployments: DeploymentInfo[]; sessions: SessionRef[]; drafts: DraftInfo[]
  mergedBranches: string[]   // branches merged into a repo's default branch (= done)
  allPrs: PrInfo[]           // PRs in any state, for linking merged/closed work by branch
  defaultBranches: string[]  // each repo's trunk (development/main) — not feature work
  branchIssues: Record<string, IssueInfo>  // branch → issue it's linked to (gh issue develop)
}
```

- `prs` — rich, open PRs (mine + ones needing my review).
- `allPrs` — light PRs in **any** state, used only to attach merged/closed links by branch.
- `mergedBranches` — local branches that are ancestors of the default branch (locally-detectable merges).
- `defaultBranches` — each repo's trunk; the checkout on this branch is treated as integration, not feature work.
- `branchIssues` — branch name → the issue it's natively linked to (`gh issue develop` / `issue.linkedBranches`); joins a worktree to its issue before any PR.

## Snapshot

```ts
interface Snapshot { items: WorkItem[]; generatedAt: string }
```

Defined in `state.ts` (and mirrored in `web/src/api.ts`). This is the exact JSON shape returned by `GET /api/state`.
