# Session attribution

This is the subtlest part of the system, so it gets its own chapter. All of it lives in `server/src/collectors/agents.ts`.

## The problem it solves

You sit in the **main checkout** (`~/github/MMGIS`) and aim terminals at different worktrees from there. So the directory a Claude session was *launched from* (its `cwd`) is a poor signal for *which work* it's doing — naively filing by launch dir would pile every session onto the main checkout / `development`. Flightdeck instead attributes a session to the worktree whose **files it actually operated on**, parsed from the transcript.

The result is two distinct directories carried on every `SessionRef`:

- **`cwd`** — launch dir, where `claude --resume <id>` must run (the transcript lives under `~/.claude/projects/<encoded cwd>/`).
- **`ownerDir`** — the worktree the session is *attributed* to, by files touched. This is what correlation joins on.

## Where transcripts live and how they're found

`encodeCwd(dir)` maps a directory to its Claude projects folder name by replacing `/` with `-`, after stripping a trailing slash:

```
/Users/cdavis/github/MMGIS   →  -Users-cdavis-github-MMGIS
/Users/cdavis/github/MMGIS/  →  -Users-cdavis-github-MMGIS   (trailing slash stripped first)
```

The trailing-slash strip matters: without it, `/x/MMGIS/` would encode to `-x-MMGIS-`, miss the real `-x-MMGIS` folder, and the worktree would show zero resumable sessions.

`collectSessions(worktreeDirs, liveIds)` iterates **every worktree dir** (`launchDir`), opens its projects folder, and scans each `*.jsonl`. A session launched from the main checkout but working on worktree B lives under the *main checkout's* folder — so it's discovered while scanning the main checkout, and only the transcript scan reveals it belongs to B.

## Scanning a transcript — `scanTranscript(file, worktreeDirs)`

Each transcript is JSONL (one JSON object per line). The scanner walks every line and does two things:

### 1. Label (first real user message)

The first `user` message that is not `isMeta`/`isCompactSummary` and whose text doesn't start with `<command-` or `<local-command` becomes the `label`, truncated to 80 chars. This skips Claude Code's caveat/slash-command preamble turns and lands on the actual first human prompt (e.g. `"work on the card plugin"`).

### 2. File-operation counting → `ownerDir`

For every `tool_use` block in assistant message content, `pathsInToolUse` extracts file paths from `file_path`, `path`, `notebook_path`, and each entry's `file_path` inside an `edits` array (covering Read/Edit/Write/NotebookEdit/MultiEdit-style inputs). Each path is bucketed by `bucketFor`:

```ts
// 1. longest matching known worktree wins (a worktree bucket, wt: true)
for (const d of worktreeDirs)
  if ((p === d || p.startsWith(d + '/')) && longest-so-far) best = d
// 2. else the ~/<user>/github/<repo> it sits under (a repo bucket, wt: false)
const m = p.match(/^(\/[^/]+\/[^/]+\/github\/[^/]+)/)
```

So a path is attributed to the **longest-matching known worktree** (longest match handles nested worktree paths correctly), or — failing that — to whatever `…/github/<repo>` root it lives under (marked `wt: false`, i.e. "some repo we don't track on this board"). Paths matching neither are ignored.

Counts accumulate per bucket. After the scan:

```ts
let ownerDir: string | null = null
if (counts.size > 0) {
  const [topKey, top] = [...counts.entries()].sort((a, b) => b[1].n - a[1].n)[0]
  ownerDir = top.wt ? topKey : null
}
```

The **dominant bucket** (most file ops) wins. Three outcomes:

1. **Dominant bucket is a known worktree** → `ownerDir = that worktree`. The session is ours, filed correctly. (Test: a session launched in the main checkout that edits two `MMGIS-card-plugin` files and one `MMGIS/AGENTS.md` file → attributed to `MMGIS-card-plugin`.)
2. **Dominant bucket is a non-tracked repo** (`wt: false`, e.g. `flightdeck`) → `ownerDir = null`. The session is *excluded* from the MMGIS board — it isn't mis-filed under the main checkout. (Test: a session dominated by `flightdeck/` files returns `null`.)
3. **No file ops anywhere** (`counts.size === 0`, a pure-conversation session — "how big is a hippo skull?") → `ownerDir = null`. **Deliberately no launch-dir fallback**, so ad-hoc chats run in the main checkout don't all pile onto `development`. (Test asserts `null`.)

## The scan cache (mtime + size)

Transcripts can be large and there are many of them, scanned every 8s. `scanTranscript` caches by a `stamp = "${mtimeMs}:${size}"`:

```ts
const cached = scanCache.get(file)
if (cached && cached.stamp === stamp) return cached.result
```

A transcript is only re-parsed when its file changes (mtime or size). The cache is an unbounded module-level `Map` keyed by file path — it grows with the number of transcript files ever seen during the process's life (see [`limitations.md`](limitations.md)). A `statSync` failure (file vanished) short-circuits to `{ ownerDir: null }`.

## From scan to SessionRef

Back in `collectSessions`, for each attributable transcript (`ownerDir != null`):

```ts
out.push({
  sessionId,                       // filename minus .jsonl
  cwd: launchDir,                  // the folder we found it under
  ownerDir,                        // the attributed worktree
  status: liveIds.has(sessionId) ? 'running' : 'resumable',
  label,
  lastActive: statSync(full).mtime.toISOString(),
})
```

The final list is sorted newest-first by `lastActive`. `liveIds` is the set of session UUIDs from `claude agents --json` — so a session is `running` iff it's both on disk and live.

## How correlation uses it

`buildWorkItems` attaches each session by `itemByDir.get(s.ownerDir)` — i.e. to the worktree item it was attributed to, not the one it was launched from. A session whose `ownerDir` is no longer a current worktree is dropped. The terminal later uses `cwd` (not `ownerDir`) to resume, because that's where the transcript actually lives.
