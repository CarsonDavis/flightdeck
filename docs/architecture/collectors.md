# Collectors

A collector is a small module that turns one external source into typed records. Each has a pure `parse*`/`read*` function (unit-tested against fixtures) and a thin `fetch*` wrapper that shells out and falls back to `[]` on failure. All shell-outs go through `server/src/exec.ts`.

## The exec wrapper (`exec.ts`)

```ts
run(cmd, args, cwd?) → { stdout, ok, error? }
```

Uses `execFile` (no shell, so no shell-injection surface). Key guards:

- `timeout: 20_000` with `killSignal: 'SIGKILL'` — a wedged command can never stall the poll loop; it's killed at 20s and `ok` comes back `false`.
- `maxBuffer: 128 MiB` — large outputs (e.g. `gh pr list --limit 200` with bodies, or a big transcript) won't blow the default 1 MiB buffer.
- On any throw it returns `{ stdout: e.stdout ?? '', ok: false, error }` — callers branch on `ok` and degrade to `[]`. It never throws.

## github (`collectors/github.ts`)

Three `gh` calls, all run with the repo dir as `cwd` so `gh` resolves the right repo.

### Open PRs — `fetchPrs` → `parseGhStatus`

```
gh pr status --json number,title,headRefName,isDraft,reviewDecision,statusCheckRollup,state,body
```

`gh pr status` returns an object with `createdBy` and `needsReview` arrays:

- `createdBy[]` → `mine: true`, `reviewRequestedFromMe: false` (PRs I authored).
- `needsReview[]` → `mine: false`, `reviewRequestedFromMe: true` (PRs wanting my review).
- `linkedIssues` ← `parseClosingIssues(body)`: issue numbers from `Closes/Fixes/Resolves #N` (case-insensitive). Drives the issue↔PR collapse in `correlate.ts`. Body-keyword only — GitHub's native `closingIssuesReferences` is not read.

`mapPr` builds each `PrInfo`. `state` is trusted from `gh` (`raw.state ?? 'OPEN'`) — a just-merged/closed PR for the current branch can surface here, so it isn't blindly assumed OPEN.

**Checks rollup** (`rollupToChecks`): maps the `statusCheckRollup` array to a single `ChecksState`. Empty/absent → `'none'`. If any check is `FAILURE`/`ERROR`/`TIMED_OUT` → `'failing'`. Else if any is `PENDING`/`IN_PROGRESS`/`QUEUED`/`''` → `'pending'`. Else → `'passing'`. It reads `state ?? conclusion` from each entry, uppercased, so it tolerates both shapes GitHub uses for different check kinds.

### All PRs (any state) — `fetchAllPrs` → `parseAllPrs`

```
gh pr list --state all --limit 200 --json number,title,headRefName,isDraft,state,body
```

Light records: `reviewDecision`/`checks` are stubbed (`''`/`'none'`), `mine`/`reviewRequestedFromMe` are `false`. Purpose: give correlation a way to attach a **clickable link** to merged/closed work by branch, even when there's no open PR. The 200-row limit is the only bound on history.

### Issues — `fetchIssues` → `parseGhIssues`

```
gh issue list --assignee @me --state open --limit 50 --json number,title,body
```

Only **my open** issues.

All three `fetch*` return `[]` when `run` reports `!ok`.

### Native issue↔PR / branch↔issue links (GraphQL)

Two extra GraphQL reads via `gh api graphql` enrich the joins (both authoritative GitHub state, not body text):

- `fetchClosingRefs(repoDir, repo)` → `Map<prNumber, issueNumbers[]>` from each open PR's `closingIssuesReferences(userLinkedOnly:false)`. Merged into `PrInfo.linkedIssues` (unioned with the body-keyword parse). `fetchPrs` runs this alongside `gh pr status`.
- `fetchLinkedBranches(repoDir, repo)` → `branchIssues: Record<branch, IssueInfo>` from each open issue's `linkedBranches` (the link `gh issue develop` creates). `ref: null` nodes (deleted branches) are skipped.

Neither can be **written** via API (no mutation to link an existing PR/branch — see [`limitations.md`](limitations.md)); they are read-only signals the correlator joins on.

## git (`collectors/git.ts`)

### Worktrees — `fetchWorktrees` → `parseWorktrees`

```
git worktree list --porcelain
```

Porcelain output is line-records separated by blank lines, e.g.:

```
worktree /Users/cdavis/github/MMGIS
HEAD 42b9e0ad
branch refs/heads/development

worktree /Users/cdavis/github/MMGIS-detached
HEAD deadbeef
detached
```

The parser keeps a running `dir`/`branch` pair, **flushing** on each new `worktree ` line and once more at the end. `branch refs/heads/X` becomes the short name `X`; if no `branch` line was seen (detached HEAD), the branch is the literal `'(detached)'`. The `HEAD`/`detached` lines are otherwise ignored.

### Merged branches — `fetchMergedBranches` → `parseMergedBranches`

```
git branch --merged <defaultBranch>
```

Lists branches fully merged into the default branch (= finished work, locally detectable). `git branch` prefixes lines with markers: `* ` (current), `+ ` (checked out in another worktree), or two leading spaces. The parser strips a leading `[*+]?\s*`, drops blanks, drops the `(HEAD detached…)` marker line (anything starting with `(`), and **excludes the default branch itself**. Result is the list of merged branch names.

> Edge case it deliberately handles: a long branch checked out in a worktree shows as `+ lean/pr-01-foundation` — the `+` and spaces are stripped so the name is clean.

## deployments (`collectors/deployments.ts`)

```
bash <config.deploymentListScript>     # MMGIS skill scripts/list.sh
```

`list.sh` prints a fixed-width table:

```
DIR                        BRANCH                         PORT   DB                     DB?      SERVER
MMGIS                      development                    8888   mmgis                  yes      down
MMGIS-lean-gating          lean/capability-gating         -      -                      no       down
```

`parseDeployments`:

1. Trims lines, drops blanks, **drops the header** (`lines.slice(1)`).
2. Splits each row on **any whitespace run** (`/\s+/`), not on `\s{2,}`. This is a deliberate choice documented inline: a long branch or dir can overflow its fixed-width column, leaving only a single space before the next field — a `\s{2,}` split would then merge fields and corrupt every later column. Because every cell value is itself space-free (basenames, branches, ports, db names, `yes/no`, `up/down`), splitting on any run is safe.
3. **6-field guard**: rows that don't split into exactly 6 fields are dropped (`.filter(f => f.length === 6)`) rather than emitting garbage.
4. Maps fields: `port` is `Number(portRaw)` unless `-`/empty (→ `null`); `db` is the raw value unless `-`/empty (→ `null`); `dbExists = dbq === 'yes'`; `serverUp = server === 'up'`; `url = port != null ? http://localhost:${port+1} : null`.

Note: there is **one** `list.sh` for the whole machine (it's a global MMGIS skill script), so deployments are collected once, not per-repo — see [`limitations.md`](limitations.md).

## agents (`collectors/agents.ts`)

Two responsibilities: list **live** sessions, and discover + attribute **resumable** ones. The attribution logic is involved enough to have its own chapter — see [`session-attribution.md`](session-attribution.md). In brief:

### Live sessions — `fetchLiveAgents` → `parseAgents`

```
claude agents --json
```

Returns a JSON array of running sessions; each parsed into `{ sessionId, cwd, status: 'running' }`. Only `sessionId` is later used (to mark on-disk sessions as running). Returns `[]` on `!ok`.

### Resumable sessions — `collectSessions` + `scanTranscript`

For each worktree dir, it computes the Claude projects folder via `encodeCwd` (slashes → dashes, with a trailing slash stripped first so `/x/MMGIS/` resolves to `-x-MMGIS`, not a non-existent `-x-MMGIS-`). It lists `*.jsonl` transcripts in that folder, scans each to determine which worktree it belongs to (`ownerDir`), and emits a `SessionRef` for every attributable one. Unattributable transcripts are skipped. Status is `'running'` if the UUID is in the live set, else `'resumable'`. Output is sorted newest-first by `lastActive`. Full mechanics in [`session-attribution.md`](session-attribution.md).

## drafts (`collectors/drafts.ts`)

Pure filesystem read, no shell-out. `readDrafts(draftsDir)`:

- Returns `[]` if the dir doesn't exist.
- Reads every `*.md` except (case-insensitively) `status.md` — `STATUS.md` is the old hand-maintained roll-up and is excluded.
- `parseFrontMatter`: only treats a file as having front matter if it **starts with** `---\n` and has a closing `\n---`. Inside, each `key: value` line matching `^([A-Za-z0-9_]+):\s*(.*)$` becomes a string entry. This is a minimal YAML subset — flat string keys only, no nesting/lists/types.
- `title` = first `^#\s+(.+)$` heading in the body, else the filename.
- `stage` = front-matter `stage` if it's one of `drafting`/`draft_reviewed`/`posted`, else defaults to `drafting`.
- `issueNumber` = `Number(fm.issue)` if present.
- `body` = the trimmed markdown after the front matter.
