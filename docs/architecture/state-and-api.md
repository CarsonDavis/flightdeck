# State orchestration & API

`server/src/state.ts` wires the collectors to the correlator, runs the poll loop, and holds the cache. `server/src/server.ts` exposes it over HTTP.

## The injected-deps pattern

`collectState` doesn't call collectors directly — it takes a `Deps` object whose methods produce each `RawState` slice. Production wiring is `liveDeps()`; tests inject fakes (see `state.test.ts`). This makes the orchestrator fully testable without `gh`/`git`/`claude` present, and is how `state.test.ts` proves a throwing collector is survived.

```ts
interface Deps {
  prs(): Promise<PrInfo[]>; issues(): Promise<IssueInfo[]>
  worktrees(): Promise<WorktreeInfo[]>; deployments(): Promise<DeploymentInfo[]>
  liveAgents(): Promise<LiveAgent[]>
  sessions(worktreeDirs: string[], liveIds: Set<string>): SessionRef[]
  drafts(): DraftInfo[]
  mergedBranches(): Promise<string[]>
  allPrs(): Promise<PrInfo[]>
  defaultBranches(): string[]
}
```

`sessions`, `drafts`, and `defaultBranches` are **synchronous** (filesystem reads / config lookups); the rest are async shell-outs.

## collectState — order and degradation

```ts
const [prs, issues, worktrees, deployments, live, mergedBranches, allPrs] =
  await Promise.all([ safe(deps.prs, []), safe(deps.issues, []), ... ])
```

1. The seven async collectors run **concurrently** via `Promise.all`, each wrapped in `safe(fn, fallback)`:
   ```ts
   const safe = async (fn, fallback) => { try { return await fn() } catch { return fallback } }
   ```
   Any rejected collector degrades to its fallback (`[]`) instead of failing the whole snapshot.
2. `liveIds` = set of running session UUIDs, built from `live`.
3. The three sync collectors run next, each in its own `try/catch` returning `[]` on throw:
   - `sessions(worktrees.map(w => w.dir), liveIds)` — note this depends on the already-resolved `worktrees`, so it can't run inside the parallel batch (it needs the worktree dirs and live ids first).
   - `drafts()`
   - `defaultBranches()`
4. All slices are assembled into `RawState` and handed to `buildWorkItems`. The returned `Snapshot` stamps `generatedAt = new Date().toISOString()`.

**Net fault-tolerance guarantee:** every individual source can fail independently and the board still renders from whatever else succeeded. A missing `list.sh`, an unauthenticated `gh`, or `claude` not on PATH each just blanks that one dimension. (The `state.test.ts` case throws from `deployments` and still gets a correlated snapshot.)

## liveDeps — production wiring

Each async collector maps over `config.repos`, runs the per-repo fetch, and `.flat()`s the results — so the design is already multi-repo-capable even though `config.repos` currently holds a single MMGIS entry. Exceptions:

- `deployments` → `fetchDeployments` (one global `list.sh`, not per-repo).
- `liveAgents` → `fetchLiveAgents` (`claude agents` is machine-wide).
- `sessions` → `collectSessions` (attribution spans all worktree dirs).
- `drafts` → flat-maps each repo's `draftsDir` (skipping repos without one).
- `defaultBranches` → each repo's configured `defaultBranch`.

`config` (`server/src/config.ts`) holds the single MMGIS repo entry (dir, default branch `development`, drafts dir under `docs/superpowers/issues`, GitHub slug `NASA-IMPACT/MMGIS`), the Claude projects dir, the `list.sh` path, and `pollIntervalMs: 8000`.

## The cache and poll loop

```ts
let cache: Snapshot = { items: [], generatedAt: new Date(0).toISOString() }
export const getCache = () => cache
export async function refresh() { cache = await collectState(liveDeps()) }
export function startPolling() {
  refresh().catch(() => {})
  setInterval(() => refresh().catch(() => {}), config.pollIntervalMs)
}
```

- The cache starts **empty** with an epoch timestamp, so `/api/state` answers immediately even before the first collection finishes.
- `startPolling` kicks off one `refresh` right away, then every 8s.
- Each `refresh` reassigns `cache` atomically (single-threaded JS — readers never see a half-built snapshot).
- `refresh().catch(() => {})` swallows any error that somehow escapes `collectState` (it shouldn't, given `safe`), so the interval never dies.

> Collection and serving are **decoupled**: `GET /api/state` returns the last cached snapshot without triggering work. So the served data is at most ~8s stale, and many concurrent readers cost nothing. The SPA also polls on its own 8s timer, independent of the server's loop, so worst-case staleness seen in the UI is up to ~16s.

## The HTTP surface (`server.ts`)

```ts
const PORT = Number(process.env.PORT ?? 4317)
app.get('/api/health', → { ok: true })
app.get('/api/state',  → getCache())   // the Snapshot
```

- `/api/health` — liveness check (used by the `RUNBOOK` smoke test and `health.test.ts`).
- `/api/state` — the cached `Snapshot`.

In **non-test** mode it `startPolling()`s and binds the server to **`127.0.0.1` only** on port 4317, then `attachTerminal(server)` mounts the WebSocket. Under `NODE_ENV=test` it does none of this — `app` is exported bare so tests can `app.listen(0)` on an ephemeral port without starting the poll loop or the terminal. The loopback-only bind is a security decision (the terminal spawns arbitrary `claude` processes) — see [`terminal.md`](terminal.md).
