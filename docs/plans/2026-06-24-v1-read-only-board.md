# Flightdeck v1 — Read-Only Board — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers-extended-cc:subagent-driven-development (recommended) or superpowers-extended-cc:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A glanceable local web board that, by observing reality (`gh`, `git`, the MMGIS deployment skill's `list.sh`, `claude agents`, and on-disk session transcripts), shows every work item's furthest pipeline stage, concurrent-state badges, a "needs my attention" lane, and links to open its PR / running deployment / issue.

**Architecture:** A thin Node+TypeScript backend runs read-only shell commands on a timer, parses each into typed records with **pure parser functions** (unit-tested against captured fixtures), **correlates** them into `WorkItem`s joined by branch / issue# / cwd, derives each item's stage + attention flags, and serves the result at `GET /api/state`. A Vite+React SPA polls that endpoint and renders a kanban-by-stage board plus a "needs me" lane. The embedded launch/resume terminal is a **later milestone**, not v1.

**Tech Stack:** Node 22, TypeScript, Express, Vitest (server + web), Vite, React 18. npm workspaces (`server`, `web`) with a single `npm run dev`. Shell-outs via `execFile`. In-memory cache; no database.

**Key design rules (from `docs/design.md` / `docs/agent-interaction-spike.md`):**
- Parsers are **pure** (`string -> typed[]`); the live command runner is a separate thin layer, so all parsing is testable without the tools installed.
- Core board **never depends on agent self-report** — every signal is observed.
- General cockpit, **MMGIS-first**: watched repos live in one config object, defaulting to MMGIS; nothing else hardcodes MMGIS.

---

## File structure

```
flightdeck/
├── package.json                 # workspaces + dev script (concurrently)
├── server/
│   ├── package.json
│   ├── tsconfig.json
│   ├── src/
│   │   ├── types.ts             # WorkItem, Stage, SessionRef, AttentionFlag, raw record types
│   │   ├── config.ts            # watched repos: { name, dir, draftsDir?, defaultBranch }[]
│   │   ├── exec.ts              # run() — execFile wrapper returning {stdout, ok, error}
│   │   ├── collectors/
│   │   │   ├── github.ts        # parseGhStatus(), parseGhIssues() + live fetchers
│   │   │   ├── git.ts           # parseWorktrees() + live fetcher
│   │   │   ├── deployments.ts   # parseDeployments() + live fetcher
│   │   │   ├── agents.ts        # parseAgents() + listResumableSessions() (fs)
│   │   │   └── drafts.ts        # readDrafts() — YAML front matter in issue .md files
│   │   ├── correlate.ts         # buildWorkItems(), deriveStage(), deriveAttention()
│   │   ├── state.ts             # collectState() orchestrator + cache + poll loop
│   │   └── server.ts            # Express app, GET /api/state, GET /api/health
│   └── test/
│       ├── fixtures/            # captured real command output (.json/.txt)
│       └── *.test.ts
└── web/
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts           # dev proxy /api -> http://localhost:4317
    ├── index.html
    └── src/
        ├── main.tsx
        ├── types.ts             # mirror of server WorkItem (shared shape)
        ├── api.ts               # fetchState()
        ├── App.tsx              # layout: header counts + attention lane + kanban
        ├── components/
        │   ├── Board.tsx        # columns by stage
        │   ├── Card.tsx         # one work item: title, badges, links
        │   ├── AttentionLane.tsx
        │   └── Badge.tsx
        └── styles.css           # modern, glanceable; color = meaning
```

Ports: backend **4317**, Vite dev **4316** (proxies `/api`).

---

## Task 0: Scaffold workspaces, TypeScript, Vitest, dev loop

**Goal:** A running skeleton — `npm run dev` boots the Express server and the Vite SPA together; `/api/health` returns ok through the Vite proxy; both test runners execute.

**Files:**
- Create: `package.json`, `server/package.json`, `server/tsconfig.json`, `server/src/server.ts`, `server/test/health.test.ts`, `web/package.json`, `web/tsconfig.json`, `web/vite.config.ts`, `web/index.html`, `web/src/main.tsx`, `web/src/App.tsx`, `.gitignore`

**Acceptance Criteria:**
- [ ] `npm install` at root installs both workspaces
- [ ] `npm run dev` starts server on :4317 and Vite on :4316
- [ ] `curl localhost:4317/api/health` → `{"ok":true}`
- [ ] `npm test` runs Vitest in both workspaces (one passing test each)

**Verify:** `cd server && npx vitest run` → 1 passed; `curl -s localhost:4317/api/health` → `{"ok":true}`

**Steps:**

- [ ] **Step 1: Root `package.json` (workspaces + dev script)**

```json
{
  "name": "flightdeck",
  "private": true,
  "workspaces": ["server", "web"],
  "scripts": {
    "dev": "concurrently -n server,web -c blue,green \"npm:dev -w server\" \"npm:dev -w web\"",
    "test": "npm test -w server && npm test -w web",
    "build": "npm run build -w web && npm run build -w server"
  },
  "devDependencies": { "concurrently": "^9.1.0" }
}
```

- [ ] **Step 2: `.gitignore`**

```
node_modules/
dist/
*.log
.DS_Store
```

- [ ] **Step 3: `server/package.json`**

```json
{
  "name": "server",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/server.ts",
    "build": "tsc -p tsconfig.json",
    "start": "node dist/server.js",
    "test": "vitest run"
  },
  "dependencies": { "express": "^4.21.2" },
  "devDependencies": {
    "@types/express": "^5.0.0", "@types/node": "^22.10.0",
    "tsx": "^4.19.2", "typescript": "^5.7.2", "vitest": "^3.0.0"
  }
}
```

- [ ] **Step 4: `server/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022", "module": "ESNext", "moduleResolution": "Bundler",
    "strict": true, "esModuleInterop": true, "skipLibCheck": true,
    "outDir": "dist", "rootDir": "src"
  },
  "include": ["src"]
}
```

- [ ] **Step 5: `server/src/server.ts` (minimal)**

```ts
import express from 'express'

const PORT = Number(process.env.PORT ?? 4317)
export const app = express()

app.get('/api/health', (_req, res) => { res.json({ ok: true }) })

if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => console.log(`[flightdeck] server on :${PORT}`))
}
```

- [ ] **Step 6: Write the failing test `server/test/health.test.ts`**

```ts
import { describe, it, expect } from 'vitest'
import request from 'node:http'
import { app } from '../src/server.js'

describe('health', () => {
  it('returns ok', async () => {
    // Use express app directly via a supertest-free fetch against a listen()
    const server = app.listen(0)
    const { port } = server.address() as any
    const res = await fetch(`http://localhost:${port}/api/health`)
    const body = await res.json()
    server.close()
    expect(body).toEqual({ ok: true })
  })
})
```

- [ ] **Step 7: Run it — expect FAIL until deps installed, then PASS**

Run: `npm install && npx vitest run -w server` (or `cd server && npx vitest run`)
Expected: PASS `1 passed`.

- [ ] **Step 8: `web` Vite+React skeleton**

`web/package.json`:
```json
{
  "name": "web",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite --port 4316",
    "build": "tsc && vite build",
    "test": "vitest run"
  },
  "dependencies": { "react": "^18.3.1", "react-dom": "^18.3.1" },
  "devDependencies": {
    "@types/react": "^18.3.12", "@types/react-dom": "^18.3.1",
    "@vitejs/plugin-react": "^4.3.4", "typescript": "^5.7.2",
    "vite": "^6.0.0", "vitest": "^3.0.0"
  }
}
```

`web/vite.config.ts`:
```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: { port: 4316, proxy: { '/api': 'http://localhost:4317' } }
})
```

`web/index.html`:
```html
<!doctype html>
<html lang="en">
  <head><meta charset="UTF-8" /><title>Flightdeck</title></head>
  <body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body>
</html>
```

`web/src/main.tsx`:
```tsx
import React from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'

createRoot(document.getElementById('root')!).render(<App />)
```

`web/src/App.tsx`:
```tsx
export function App() { return <h1>Flightdeck</h1> }
```

`web/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022", "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext", "moduleResolution": "Bundler", "jsx": "react-jsx",
    "strict": true, "esModuleInterop": true, "skipLibCheck": true, "noEmit": true
  },
  "include": ["src"]
}
```

Add a trivial `web/test/smoke.test.ts`: `import {expect,it} from 'vitest'; it('math',()=>expect(1+1).toBe(2))`.

- [ ] **Step 9: Commit**

```bash
git add -A && git commit -m "chore: scaffold server+web workspaces, dev loop, health endpoint"
```

---

## Task 1: Types + config

**Goal:** Define the shared domain types and the watched-repo config that every collector and the correlator depend on.

**Files:**
- Create: `server/src/types.ts`, `server/src/config.ts`, `server/test/config.test.ts`

**Acceptance Criteria:**
- [ ] `Stage`, `WorkItem`, `SessionRef`, `AttentionFlag`, and raw record types exist and compile
- [ ] `config.repos` defaults to MMGIS with `dir` and `draftsDir`

**Verify:** `cd server && npx vitest run test/config.test.ts` → PASS

**Steps:**

- [ ] **Step 1: `server/src/types.ts`**

```ts
export type Stage =
  | 'drafting' | 'draft_reviewed' | 'posted'
  | 'in_progress' | 'deployed' | 'pr_out' | 'review_activity' | 'merged'

export type AttentionFlag =
  | 'review_changes_requested'   // my PR has changes requested
  | 'review_requested_from_me'   // someone wants my review
  | 'checks_failing'             // my PR's CI is red
  | 'pr_approved_ready'          // my PR approved + not draft
  | 'deployment_down'            // a deployment exists but server is down

export type ChecksState = 'passing' | 'failing' | 'pending' | 'none'

export interface PrInfo {
  number: number; url: string; title: string; isDraft: boolean
  reviewDecision: '' | 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED'
  checks: ChecksState; headRefName: string; mine: boolean
  reviewRequestedFromMe: boolean
}
export interface IssueInfo { number: number; url: string; title: string }
export interface WorktreeInfo { dir: string; branch: string }
export interface DeploymentInfo {
  dir: string; branch: string; port: number | null; db: string | null
  dbExists: boolean; serverUp: boolean; url: string | null
}
export interface SessionRef {
  sessionId: string; cwd: string
  status: 'running' | 'resumable'
  label?: string; lastActive?: string
}
export interface DraftInfo {
  file: string; title: string
  stage: 'drafting' | 'draft_reviewed' | 'posted'
  issueNumber?: number
}

export interface WorkItem {
  id: string                 // stable key (issue#, else branch, else draft file)
  title: string
  stage: Stage               // furthest reached
  badges: Stage[]            // concurrent states
  attention: AttentionFlag[]
  issue?: IssueInfo
  pr?: PrInfo
  worktree?: WorktreeInfo
  deployment?: DeploymentInfo
  sessions: SessionRef[]
  updatedAt?: string
}

export interface RawState {
  prs: PrInfo[]; issues: IssueInfo[]; worktrees: WorktreeInfo[]
  deployments: DeploymentInfo[]; sessions: SessionRef[]; drafts: DraftInfo[]
}
```

- [ ] **Step 2: `server/src/config.ts`**

```ts
import os from 'node:os'
import path from 'node:path'

export interface RepoConfig {
  name: string
  dir: string
  draftsDir?: string      // absolute dir of issue .md drafts
  githubRepo?: string     // owner/name, for URL building
}

const HOME = os.homedir()

export const config = {
  githubLogin: '@me',     // gh resolves @me; used for assignee/review filters
  repos: [
    {
      name: 'MMGIS',
      dir: path.join(HOME, 'github/MMGIS'),
      draftsDir: path.join(HOME, 'github/MMGIS/docs/superpowers/issues'),
      githubRepo: 'NASA-IMPACT/MMGIS',
    },
  ] as RepoConfig[],
  claudeProjectsDir: path.join(HOME, '.claude/projects'),
  deploymentListScript: path.join(
    HOME, 'github/MMGIS/.claude/skills/mmgis-deployment/scripts/list.sh'),
  pollIntervalMs: 8000,
}
```

- [ ] **Step 3: Test `server/test/config.test.ts`**

```ts
import { describe, it, expect } from 'vitest'
import { config } from '../src/config.js'

describe('config', () => {
  it('defaults to MMGIS with a drafts dir', () => {
    const mmgis = config.repos.find(r => r.name === 'MMGIS')
    expect(mmgis).toBeTruthy()
    expect(mmgis!.draftsDir).toMatch(/superpowers\/issues$/)
    expect(mmgis!.githubRepo).toBe('NASA-IMPACT/MMGIS')
  })
})
```

- [ ] **Step 4: Run → PASS, then commit**

```bash
npx vitest run test/config.test.ts
git add -A && git commit -m "feat: domain types + watched-repo config"
```

---

## Task 2: GitHub collector (PRs + issues)

**Goal:** Pure parsers turning `gh pr status --json …` and `gh issue list --json …` output into `PrInfo[]` / `IssueInfo[]`, plus thin live fetchers.

**Files:**
- Create: `server/src/collectors/github.ts`, `server/src/exec.ts`, `server/test/github.test.ts`, `server/test/fixtures/gh-status.json`, `server/test/fixtures/gh-issues.json`

**Acceptance Criteria:**
- [ ] `parseGhStatus(json)` splits `createdBy` (mine=true) and `needsReview` (reviewRequestedFromMe=true), maps `statusCheckRollup` → `ChecksState`, builds PR `url`
- [ ] `parseGhIssues(json, repo)` → `IssueInfo[]` with `url`
- [ ] Empty/`""` reviewDecision preserved; draft flag preserved

**Verify:** `cd server && npx vitest run test/github.test.ts` → PASS

**Steps:**

- [ ] **Step 1: Capture fixtures (real output)**

```bash
cd ~/github/MMGIS
gh pr status --json number,title,headRefName,isDraft,reviewDecision,statusCheckRollup \
  > ~/github/flightdeck/server/test/fixtures/gh-status.json
gh issue list --assignee "@me" --state open --limit 20 \
  --json number,title,updatedAt > ~/github/flightdeck/server/test/fixtures/gh-issues.json
```
(If `gh` is unavailable in the worker env, use this minimal stand-in for `gh-status.json`:)
```json
{ "createdBy": [
    {"number":155,"title":"Centralize gating","headRefName":"lean/capability-gating","isDraft":false,"reviewDecision":"","statusCheckRollup":[]},
    {"number":150,"title":"jsdom env","headRefName":"tests-jsdom","isDraft":false,"reviewDecision":"CHANGES_REQUESTED","statusCheckRollup":[{"state":"FAILURE"}]}
  ],
  "needsReview": [
    {"number":161,"title":"Floating panels","headRefName":"feat/floating-panels","isDraft":false,"reviewDecision":"REVIEW_REQUIRED","statusCheckRollup":[{"state":"SUCCESS"}]}
  ]
}
```

- [ ] **Step 2: `server/src/exec.ts` (live runner — kept thin and separate from parsers)**

```ts
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
const pexec = promisify(execFile)

export interface RunResult { stdout: string; ok: boolean; error?: string }

export async function run(cmd: string, args: string[], cwd?: string): Promise<RunResult> {
  try {
    const { stdout } = await pexec(cmd, args, { cwd, maxBuffer: 16 * 1024 * 1024 })
    return { stdout, ok: true }
  } catch (e: any) {
    return { stdout: e?.stdout ?? '', ok: false, error: e?.message ?? String(e) }
  }
}
```

- [ ] **Step 3: Write failing tests `server/test/github.test.ts`**

```ts
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { parseGhStatus, parseGhIssues } from '../src/collectors/github.js'

const status = readFileSync(new URL('./fixtures/gh-status.json', import.meta.url), 'utf8')

describe('parseGhStatus', () => {
  const prs = parseGhStatus(status, 'NASA-IMPACT/MMGIS')
  it('marks createdBy as mine and needsReview as review-requested', () => {
    const mine = prs.filter(p => p.mine)
    const reqs = prs.filter(p => p.reviewRequestedFromMe)
    expect(mine.length).toBeGreaterThan(0)
    expect(reqs.every(p => !p.mine)).toBe(true)
  })
  it('maps a FAILURE rollup to checks=failing', () => {
    const failing = prs.find(p => p.checks === 'failing')
    expect(failing).toBeTruthy()
  })
  it('builds a github PR url', () => {
    expect(prs[0].url).toMatch(/^https:\/\/github\.com\/NASA-IMPACT\/MMGIS\/pull\/\d+$/)
  })
})

describe('parseGhIssues', () => {
  it('builds issue urls', () => {
    const issues = parseGhIssues(
      '[{"number":157,"title":"Seed config","updatedAt":"2026-06-18T16:16:54Z"}]',
      'NASA-IMPACT/MMGIS')
    expect(issues[0].url).toBe('https://github.com/NASA-IMPACT/MMGIS/issues/157')
  })
})
```

- [ ] **Step 4: Run → FAIL (module not found), then implement `server/src/collectors/github.ts`**

```ts
import { run } from '../exec.js'
import type { PrInfo, IssueInfo, ChecksState } from '../types.js'

function rollupToChecks(rollup: any[]): ChecksState {
  if (!Array.isArray(rollup) || rollup.length === 0) return 'none'
  const states = rollup.map(c => (c.state ?? c.conclusion ?? '').toUpperCase())
  if (states.some(s => s === 'FAILURE' || s === 'ERROR' || s === 'TIMED_OUT')) return 'failing'
  if (states.some(s => s === 'PENDING' || s === 'IN_PROGRESS' || s === 'QUEUED' || s === '')) return 'pending'
  return 'passing'
}

function mapPr(raw: any, repo: string, mine: boolean, reviewReq: boolean): PrInfo {
  return {
    number: raw.number, title: raw.title, headRefName: raw.headRefName,
    isDraft: !!raw.isDraft, reviewDecision: raw.reviewDecision ?? '',
    checks: rollupToChecks(raw.statusCheckRollup ?? []),
    url: `https://github.com/${repo}/pull/${raw.number}`,
    mine, reviewRequestedFromMe: reviewReq,
  }
}

export function parseGhStatus(json: string, repo: string): PrInfo[] {
  const o = JSON.parse(json || '{}')
  const created = (o.createdBy ?? []).map((r: any) => mapPr(r, repo, true, false))
  const needs = (o.needsReview ?? []).map((r: any) => mapPr(r, repo, false, true))
  return [...created, ...needs]
}

export function parseGhIssues(json: string, repo: string): IssueInfo[] {
  return (JSON.parse(json || '[]') as any[]).map(r => ({
    number: r.number, title: r.title,
    url: `https://github.com/${repo}/issues/${r.number}`,
  }))
}

export async function fetchPrs(repoDir: string, repo: string): Promise<PrInfo[]> {
  const r = await run('gh', ['pr', 'status', '--json',
    'number,title,headRefName,isDraft,reviewDecision,statusCheckRollup'], repoDir)
  return r.ok ? parseGhStatus(r.stdout, repo) : []
}

export async function fetchIssues(repoDir: string, repo: string): Promise<IssueInfo[]> {
  const r = await run('gh', ['issue', 'list', '--assignee', '@me', '--state', 'open',
    '--limit', '50', '--json', 'number,title,updatedAt'], repoDir)
  return r.ok ? parseGhIssues(r.stdout, repo) : []
}
```

- [ ] **Step 5: Run → PASS, then commit**

```bash
npx vitest run test/github.test.ts
git add -A && git commit -m "feat: github collector (PRs split mine/needs-review, issues, checks)"
```

---

## Task 3: Git worktree collector

**Goal:** Pure parser for `git worktree list --porcelain` → `WorktreeInfo[]` (dir + short branch).

**Files:**
- Create: `server/src/collectors/git.ts`, `server/test/git.test.ts`

**Acceptance Criteria:**
- [ ] Parses porcelain blocks; strips `refs/heads/`; handles a detached worktree (no `branch` line) as `branch: '(detached)'`

**Verify:** `cd server && npx vitest run test/git.test.ts` → PASS

**Steps:**

- [ ] **Step 1: Failing test `server/test/git.test.ts`**

```ts
import { describe, it, expect } from 'vitest'
import { parseWorktrees } from '../src/collectors/git.js'

const sample = `worktree /Users/cdavis/github/MMGIS
HEAD 42b9e0ad
branch refs/heads/development

worktree /Users/cdavis/github/MMGIS-card-plugin
HEAD 4708dc68
branch refs/heads/fix/card-upload-subdir

worktree /Users/cdavis/github/MMGIS-detached
HEAD deadbeef
detached
`

describe('parseWorktrees', () => {
  const wts = parseWorktrees(sample)
  it('parses dir + short branch', () => {
    expect(wts[0]).toEqual({ dir: '/Users/cdavis/github/MMGIS', branch: 'development' })
    expect(wts[1].branch).toBe('fix/card-upload-subdir')
  })
  it('handles detached', () => {
    expect(wts[2].branch).toBe('(detached)')
  })
})
```

- [ ] **Step 2: Implement `server/src/collectors/git.ts`**

```ts
import { run } from '../exec.js'
import type { WorktreeInfo } from '../types.js'

export function parseWorktrees(porcelain: string): WorktreeInfo[] {
  const out: WorktreeInfo[] = []
  let dir = '', branch = ''
  const flush = () => { if (dir) out.push({ dir, branch: branch || '(detached)' }); dir = ''; branch = '' }
  for (const line of porcelain.split('\n')) {
    if (line.startsWith('worktree ')) { flush(); dir = line.slice(9).trim() }
    else if (line.startsWith('branch ')) { branch = line.slice(7).replace('refs/heads/', '').trim() }
  }
  flush()
  return out
}

export async function fetchWorktrees(repoDir: string): Promise<WorktreeInfo[]> {
  const r = await run('git', ['worktree', 'list', '--porcelain'], repoDir)
  return r.ok ? parseWorktrees(r.stdout) : []
}
```

- [ ] **Step 3: Run → PASS, commit**

```bash
npx vitest run test/git.test.ts
git add -A && git commit -m "feat: git worktree collector"
```

---

## Task 4: Deployments collector (`list.sh`)

**Goal:** Pure parser for the MMGIS deployment skill's `list.sh` table → `DeploymentInfo[]`, building the clickable dashboard URL (`http://localhost:<PORT+1>` per the skill's dev convention).

**Files:**
- Create: `server/src/collectors/deployments.ts`, `server/test/deployments.test.ts`

**Acceptance Criteria:**
- [ ] Skips the header row; maps `DB?`→`dbExists`, `SERVER`→`serverUp`
- [ ] `port` `'-'` → `null`; numeric otherwise; `url` = `http://localhost:${port+1}` when port present else `null`
- [ ] Robust to variable whitespace (split on 2+ spaces)

**Verify:** `cd server && npx vitest run test/deployments.test.ts` → PASS

**Steps:**

- [ ] **Step 1: Failing test `server/test/deployments.test.ts`**

```ts
import { describe, it, expect } from 'vitest'
import { parseDeployments } from '../src/collectors/deployments.js'

const sample = `DIR                        BRANCH                         PORT   DB                     DB?      SERVER
MMGIS                      development                    8888   mmgis                  yes      down
MMGIS-issue-skill          feature/issue-skill            9028   mmgis_issue_skill      yes      up
MMGIS-lean-gating          lean/capability-gating         -      -                      no       down`

describe('parseDeployments', () => {
  const d = parseDeployments(sample)
  it('parses rows and computes dashboard url (port+1)', () => {
    expect(d[0]).toMatchObject({ dir: 'MMGIS', port: 8888, dbExists: true, serverUp: false,
      url: 'http://localhost:8889' })
    expect(d[1].serverUp).toBe(true)
  })
  it('handles missing port/db', () => {
    expect(d[2]).toMatchObject({ port: null, db: null, dbExists: false, url: null })
  })
})
```

- [ ] **Step 2: Implement `server/src/collectors/deployments.ts`**

```ts
import { run } from '../exec.js'
import { config } from '../config.js'
import type { DeploymentInfo } from '../types.js'

export function parseDeployments(table: string): DeploymentInfo[] {
  const lines = table.split('\n').map(l => l.trimEnd()).filter(Boolean)
  const rows = lines.slice(1) // drop header
  return rows.map(line => {
    const [dir, branch, portRaw, dbRaw, dbq, server] = line.split(/\s{2,}/)
    const port = portRaw && portRaw !== '-' ? Number(portRaw) : null
    const db = dbRaw && dbRaw !== '-' ? dbRaw : null
    return {
      dir, branch,
      port, db,
      dbExists: dbq === 'yes',
      serverUp: server === 'up',
      url: port != null ? `http://localhost:${port + 1}` : null,
    }
  })
}

export async function fetchDeployments(): Promise<DeploymentInfo[]> {
  const r = await run('bash', [config.deploymentListScript])
  return r.ok ? parseDeployments(r.stdout) : []
}
```

- [ ] **Step 3: Run → PASS, commit**

```bash
npx vitest run test/deployments.test.ts
git add -A && git commit -m "feat: deployments collector (list.sh -> clickable localhost url)"
```

---

## Task 5: Agents collector (live + resumable sessions)

**Goal:** Pure parser for `claude agents --json` → live `SessionRef[]`, plus an fs lister that finds resumable sessions per worktree from `~/.claude/projects/<encoded-cwd>/*.jsonl`, with a cheap label (first user message) and recency (mtime).

**Files:**
- Create: `server/src/collectors/agents.ts`, `server/test/agents.test.ts`, `server/test/fixtures/agents.json`

**Acceptance Criteria:**
- [ ] `parseAgents(json)` → `SessionRef[]` with `status:'running'`, carrying `cwd`/`sessionId`
- [ ] `encodeCwd('/Users/cdavis/github/MMGIS')` → `-Users-cdavis-github-MMGIS`
- [ ] `listResumableSessions(dir)` reads `<projects>/<encodeCwd(dir)>/*.jsonl`, returns `SessionRef[]` (`status:'resumable'`, `lastActive` from mtime), excludes UUIDs already live

**Verify:** `cd server && npx vitest run test/agents.test.ts` → PASS

**Steps:**

- [ ] **Step 1: Fixture `server/test/fixtures/agents.json`**

```json
[
  {"pid":11277,"cwd":"/Users/cdavis/github/MMGIS","kind":"interactive","startedAt":1781621039949,"sessionId":"9384c161-5a3b-472d-bb85-fa55b79ce8f2","status":"idle"},
  {"pid":24335,"cwd":"/Users/cdavis/github/MMGIS-card-plugin","kind":"interactive","startedAt":1782140028506,"sessionId":"66898c81-97cd-4a10-9ddc-d4a5d68864ee","status":"busy"}
]
```

- [ ] **Step 2: Failing test `server/test/agents.test.ts`**

```ts
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { parseAgents, encodeCwd } from '../src/collectors/agents.js'

const json = readFileSync(new URL('./fixtures/agents.json', import.meta.url), 'utf8')

describe('agents', () => {
  it('encodeCwd turns slashes into dashes', () => {
    expect(encodeCwd('/Users/cdavis/github/MMGIS')).toBe('-Users-cdavis-github-MMGIS')
  })
  it('parseAgents marks sessions running and keeps cwd/status', () => {
    const s = parseAgents(json)
    expect(s).toHaveLength(2)
    expect(s[0]).toMatchObject({ sessionId: '9384c161-5a3b-472d-bb85-fa55b79ce8f2',
      cwd: '/Users/cdavis/github/MMGIS', status: 'running' })
  })
})
```

- [ ] **Step 3: Implement `server/src/collectors/agents.ts`**

```ts
import { readdirSync, statSync, readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { run } from '../exec.js'
import { config } from '../config.js'
import type { SessionRef } from '../types.js'

export function encodeCwd(dir: string): string {
  return dir.replace(/\//g, '-')
}

export function parseAgents(json: string): SessionRef[] {
  return (JSON.parse(json || '[]') as any[]).map(a => ({
    sessionId: a.sessionId, cwd: a.cwd, status: 'running' as const,
  }))
}

function firstUserMessage(file: string): string | undefined {
  try {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!line.trim()) continue
      const o = JSON.parse(line)
      const content = o?.message?.content ?? o?.content
      if (o?.type === 'user' && typeof content === 'string') return content.slice(0, 80)
      if (o?.type === 'user' && Array.isArray(content)) {
        const t = content.find((c: any) => c.type === 'text')?.text
        if (t) return String(t).slice(0, 80)
      }
    }
  } catch { /* ignore unreadable transcript */ }
  return undefined
}

export function listResumableSessions(dir: string, liveIds: Set<string>): SessionRef[] {
  const projDir = path.join(config.claudeProjectsDir, encodeCwd(dir))
  if (!existsSync(projDir)) return []
  return readdirSync(projDir)
    .filter(f => f.endsWith('.jsonl'))
    .map(f => {
      const full = path.join(projDir, f)
      const sessionId = f.replace(/\.jsonl$/, '')
      return {
        sessionId, cwd: dir, status: 'resumable' as const,
        label: firstUserMessage(full),
        lastActive: statSync(full).mtime.toISOString(),
      }
    })
    .filter(s => !liveIds.has(s.sessionId))
    .sort((a, b) => (b.lastActive ?? '').localeCompare(a.lastActive ?? ''))
}

export async function fetchAgents(): Promise<SessionRef[]> {
  const r = await run('claude', ['agents', '--json'])
  return r.ok ? parseAgents(r.stdout) : []
}
```

- [ ] **Step 4: Run → PASS, commit**

```bash
npx vitest run test/agents.test.ts
git add -A && git commit -m "feat: agents collector (live claude agents --json + resumable on-disk sessions)"
```

---

## Task 6: Drafts collector (YAML front matter)

**Goal:** Read each issue `.md` in a repo's `draftsDir`, parse optional YAML front matter for `stage`/`issue`, default to `drafting` when absent.

**Files:**
- Create: `server/src/collectors/drafts.ts`, `server/test/drafts.test.ts`

**Acceptance Criteria:**
- [ ] Front matter `stage: draft_reviewed` and `issue: 156` parsed; title from first `# ` heading
- [ ] No front matter → `stage:'drafting'`, `issueNumber` undefined
- [ ] `STATUS.md` and non-`.md` files ignored

**Verify:** `cd server && npx vitest run test/drafts.test.ts` → PASS

**Steps:**

- [ ] **Step 1: Failing test `server/test/drafts.test.ts`** (uses a temp dir)

```ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { readDrafts } from '../src/collectors/drafts.js'

let dir: string
beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'fd-drafts-'))
  writeFileSync(path.join(dir, '2026-06-16-a.md'),
    '---\nstage: draft_reviewed\nissue: 156\n---\n# Title A\n\nbody')
  writeFileSync(path.join(dir, '2026-06-17-b.md'), '# Title B\n\nno front matter')
  writeFileSync(path.join(dir, 'STATUS.md'), '# Issue draft status')
})
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('readDrafts', () => {
  it('parses front matter and defaults', () => {
    const d = readDrafts(dir).sort((a, b) => a.file.localeCompare(b.file))
    expect(d).toHaveLength(2)
    expect(d[0]).toMatchObject({ title: 'Title A', stage: 'draft_reviewed', issueNumber: 156 })
    expect(d[1]).toMatchObject({ title: 'Title B', stage: 'drafting' })
  })
})
```

- [ ] **Step 2: Implement `server/src/collectors/drafts.ts`** (tiny hand-rolled front-matter reader; no YAML dep needed for flat keys)

```ts
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import type { DraftInfo } from '../types.js'

const VALID = new Set(['drafting', 'draft_reviewed', 'posted'])

function parseFrontMatter(text: string): { fm: Record<string, string>; body: string } {
  if (!text.startsWith('---\n')) return { fm: {}, body: text }
  const end = text.indexOf('\n---', 4)
  if (end === -1) return { fm: {}, body: text }
  const fm: Record<string, string> = {}
  for (const line of text.slice(4, end).split('\n')) {
    const m = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/)
    if (m) fm[m[1]] = m[2].trim()
  }
  return { fm, body: text.slice(end + 4) }
}

export function readDrafts(draftsDir: string): DraftInfo[] {
  if (!existsSync(draftsDir)) return []
  return readdirSync(draftsDir)
    .filter(f => f.endsWith('.md') && f.toLowerCase() !== 'status.md')
    .map(f => {
      const text = readFileSync(path.join(draftsDir, f), 'utf8')
      const { fm, body } = parseFrontMatter(text)
      const heading = body.match(/^#\s+(.+)$/m)?.[1]?.trim()
      const stage = (VALID.has(fm.stage) ? fm.stage : 'drafting') as DraftInfo['stage']
      const issueNumber = fm.issue ? Number(fm.issue) : undefined
      return { file: f, title: heading ?? f, stage, issueNumber }
    })
}
```

- [ ] **Step 3: Run → PASS, commit**

```bash
npx vitest run test/drafts.test.ts
git add -A && git commit -m "feat: drafts collector (issue .md front matter -> stage)"
```

---

## Task 7: Correlator — build WorkItems, derive stage + attention

**Goal:** Pure functions that join all raw records into `WorkItem[]` (keyed by issue#, else branch, else draft file), derive the furthest `stage` + concurrent `badges`, and compute `attention` flags. This is the brain; it is fully unit-tested.

**Files:**
- Create: `server/src/correlate.ts`, `server/test/correlate.test.ts`

**Acceptance Criteria:**
- [ ] Joins: PR↔worktree by `headRefName===branch`; deployment↔worktree by `dir` basename; sessions↔worktree by `cwd` prefix; draft↔issue by `issueNumber`; issue↔PR by issue number referenced in draft or PR branch
- [ ] `deriveStage` returns the furthest of: merged > review_activity > pr_out > deployed > in_progress > posted > draft_reviewed > drafting
- [ ] `badges` lists every concurrently-true stage (e.g. in_progress + deployed + pr_out)
- [ ] `deriveAttention`: `review_changes_requested` when my PR `reviewDecision==='CHANGES_REQUESTED'`; `review_requested_from_me` for needsReview PRs; `checks_failing` when my PR `checks==='failing'`; `pr_approved_ready` when my PR `APPROVED` && !draft; `deployment_down` when a deployment exists with `serverUp===false`
- [ ] An unmatched live session (cwd not under any watched worktree) does not crash; it's dropped from items (surfaced separately is a later concern)

**Verify:** `cd server && npx vitest run test/correlate.test.ts` → PASS

**Steps:**

- [ ] **Step 1: Failing test `server/test/correlate.test.ts`**

```ts
import { describe, it, expect } from 'vitest'
import { buildWorkItems } from '../src/correlate.js'
import type { RawState } from '../src/types.js'

const raw: RawState = {
  prs: [{ number: 150, title: 'jsdom', headRefName: 'tests-jsdom',
    isDraft: false, reviewDecision: 'CHANGES_REQUESTED', checks: 'failing',
    url: 'https://github.com/x/y/pull/150', mine: true, reviewRequestedFromMe: false }],
  issues: [{ number: 148, title: 'jsdom env', url: 'https://github.com/x/y/issues/148' }],
  worktrees: [{ dir: '/Users/cdavis/github/MMGIS-tests-jsdom', branch: 'tests-jsdom' }],
  deployments: [{ dir: 'MMGIS-tests-jsdom', branch: 'tests-jsdom', port: 9000,
    db: 'mmgis_x', dbExists: true, serverUp: false, url: 'http://localhost:9001' }],
  sessions: [{ sessionId: 'abc', cwd: '/Users/cdavis/github/MMGIS-tests-jsdom', status: 'running' }],
  drafts: [{ file: '2026-06-16-jsdom.md', title: 'jsdom env', stage: 'posted', issueNumber: 148 }],
}

describe('buildWorkItems', () => {
  const items = buildWorkItems(raw)
  it('joins pr+worktree+deployment+session+draft into one item', () => {
    const it0 = items.find(i => i.pr?.number === 150)!
    expect(it0.worktree?.branch).toBe('tests-jsdom')
    expect(it0.deployment?.url).toBe('http://localhost:9001')
    expect(it0.sessions.some(s => s.status === 'running')).toBe(true)
  })
  it('derives furthest stage = pr_out and badges include in_progress+deployed', () => {
    const it0 = items.find(i => i.pr?.number === 150)!
    expect(it0.stage).toBe('pr_out')
    expect(it0.badges).toEqual(expect.arrayContaining(['in_progress', 'deployed', 'pr_out']))
  })
  it('flags attention: changes requested, checks failing, deployment down', () => {
    const it0 = items.find(i => i.pr?.number === 150)!
    expect(it0.attention).toEqual(expect.arrayContaining(
      ['review_changes_requested', 'checks_failing', 'deployment_down']))
  })
})
```

- [ ] **Step 2: Implement `server/src/correlate.ts`**

```ts
import path from 'node:path'
import type {
  RawState, WorkItem, Stage, AttentionFlag, PrInfo, DeploymentInfo,
} from './types.js'

const ORDER: Stage[] = ['drafting','draft_reviewed','posted','in_progress','deployed','pr_out','review_activity','merged']
const furthest = (stages: Stage[]): Stage =>
  stages.reduce((a, b) => (ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a), 'drafting')

function deriveBadges(i: Partial<WorkItem>, draftStage?: Stage): Stage[] {
  const b = new Set<Stage>()
  if (draftStage) b.add(draftStage)
  if (i.issue) b.add('posted')
  if (i.worktree) b.add('in_progress')
  if (i.deployment) b.add('deployed')
  if (i.pr) {
    b.add('pr_out')
    if (i.pr.reviewDecision === 'CHANGES_REQUESTED' || i.pr.reviewDecision === 'APPROVED')
      b.add('review_activity')
  }
  return ORDER.filter(s => b.has(s))
}

function deriveAttention(pr?: PrInfo, dep?: DeploymentInfo): AttentionFlag[] {
  const a: AttentionFlag[] = []
  if (pr?.mine && pr.reviewDecision === 'CHANGES_REQUESTED') a.push('review_changes_requested')
  if (pr?.reviewRequestedFromMe) a.push('review_requested_from_me')
  if (pr?.mine && pr.checks === 'failing') a.push('checks_failing')
  if (pr?.mine && pr.reviewDecision === 'APPROVED' && !pr.isDraft) a.push('pr_approved_ready')
  if (dep && !dep.serverUp) a.push('deployment_down')
  return a
}

export function buildWorkItems(raw: RawState): WorkItem[] {
  const byBranch = new Map<string, WorkItem>()
  const ensure = (key: string): WorkItem => {
    let w = byBranch.get(key)
    if (!w) { w = { id: key, title: key, stage: 'drafting', badges: [], attention: [], sessions: [] }; byBranch.set(key, w) }
    return w
  }

  // worktrees are the spine for active work; key by branch
  for (const wt of raw.worktrees) {
    const w = ensure(wt.branch)
    w.worktree = wt
    w.title = wt.branch
  }
  for (const pr of raw.prs) {
    const w = ensure(pr.headRefName)
    w.pr = pr; w.title = pr.title
    if (pr.number) w.id = `pr-${pr.number}`
  }
  for (const dep of raw.deployments) {
    // match deployment dir basename to a worktree dir basename
    const wt = raw.worktrees.find(t => path.basename(t.dir) === dep.dir)
    if (wt) ensure(wt.branch).deployment = dep
  }
  for (const s of raw.sessions) {
    const wt = raw.worktrees.find(t => s.cwd === t.dir || s.cwd.startsWith(t.dir + '/'))
    if (wt) ensure(wt.branch).sessions.push(s)
  }
  // drafts/issues: attach by issue number to any item whose PR closes it, else standalone
  for (const d of raw.drafts) {
    const issue = d.issueNumber ? raw.issues.find(i => i.number === d.issueNumber) : undefined
    // standalone draft item keyed by file (no worktree yet)
    const key = `draft-${d.file}`
    const w = ensure(key)
    w.title = d.title
    if (issue) w.issue = issue
    ;(w as any)._draftStage = d.stage
  }
  for (const issue of raw.issues) {
    // attach issue to a PR item if a draft linked them; else leave as its own posted item
    const linked = [...byBranch.values()].find(w => w.issue?.number === issue.number)
    if (!linked) { const w = ensure(`issue-${issue.number}`); w.issue = issue; w.title = issue.title }
  }

  const items = [...byBranch.values()]
  for (const w of items) {
    const draftStage = (w as any)._draftStage as Stage | undefined
    w.badges = deriveBadges(w, draftStage)
    w.stage = furthest(w.badges.length ? w.badges : [draftStage ?? 'drafting'])
    w.attention = deriveAttention(w.pr, w.deployment)
    delete (w as any)._draftStage
  }
  return items
}
```

(Note: this is intentionally a first, legible correlation pass. The join heuristics — especially draft↔worktree↔issue when no PR exists yet — are expected to be refined in milestone 2 once real data exposes edge cases. The unit test pins the primary "everything linked by branch" path.)

- [ ] **Step 3: Run → PASS, commit**

```bash
npx vitest run test/correlate.test.ts
git add -A && git commit -m "feat: correlator — join sources, derive stage/badges/attention"
```

---

## Task 8: State orchestrator + `/api/state`

**Goal:** Run every collector across all configured repos, correlate, cache the result, refresh on a timer, and serve it at `GET /api/state`.

**Files:**
- Modify: `server/src/server.ts`
- Create: `server/src/state.ts`, `server/test/state.test.ts`

**Acceptance Criteria:**
- [ ] `collectState(deps)` accepts injected collector fns (so it's testable with fakes) and returns `{ items, generatedAt }`
- [ ] `GET /api/state` returns the cached snapshot as JSON
- [ ] A failing collector (throws) degrades to `[]` for that source, never 500s the endpoint

**Verify:** `cd server && npx vitest run test/state.test.ts` → PASS; manually `curl localhost:4317/api/state` returns items

**Steps:**

- [ ] **Step 1: Failing test `server/test/state.test.ts`** (inject fakes — no real commands)

```ts
import { describe, it, expect } from 'vitest'
import { collectState } from '../src/state.js'

describe('collectState', () => {
  it('correlates injected fakes and survives a throwing collector', async () => {
    const snap = await collectState({
      prs: async () => [{ number: 1, title: 'P', headRefName: 'b', isDraft: false,
        reviewDecision: '', checks: 'none', url: 'u', mine: true, reviewRequestedFromMe: false }],
      issues: async () => [],
      worktrees: async () => [{ dir: '/x/repo-b', branch: 'b' }],
      deployments: async () => { throw new Error('list.sh missing') },
      sessions: async () => [],
      resumable: () => [],
      drafts: () => [],
    })
    expect(snap.items.find(i => i.pr?.number === 1)).toBeTruthy()
    expect(snap.generatedAt).toBeTruthy()
  })
})
```

- [ ] **Step 2: Implement `server/src/state.ts`**

```ts
import { config } from './config.js'
import { buildWorkItems } from './correlate.js'
import { fetchPrs, fetchIssues } from './collectors/github.js'
import { fetchWorktrees } from './collectors/git.js'
import { fetchDeployments } from './collectors/deployments.js'
import { fetchAgents, listResumableSessions } from './collectors/agents.js'
import { readDrafts } from './collectors/drafts.js'
import type { WorkItem, RawState, SessionRef, WorktreeInfo } from './types.js'

export interface Snapshot { items: WorkItem[]; generatedAt: string }

interface Deps {
  prs(): Promise<RawState['prs']>; issues(): Promise<RawState['issues']>
  worktrees(): Promise<WorktreeInfo[]>; deployments(): Promise<RawState['deployments']>
  sessions(): Promise<SessionRef[]>
  resumable(dir: string, live: Set<string>): SessionRef[]
  drafts(): RawState['drafts']
}

const safe = async <T>(fn: () => Promise<T>, fallback: T): Promise<T> => {
  try { return await fn() } catch { return fallback }
}

export async function collectState(deps: Deps): Promise<Snapshot> {
  const [prs, issues, worktrees, deployments, live] = await Promise.all([
    safe(deps.prs, []), safe(deps.issues, []), safe(deps.worktrees, []),
    safe(deps.deployments, []), safe(deps.sessions, []),
  ])
  const liveIds = new Set(live.map(s => s.sessionId))
  const resumable = worktrees.flatMap(w => { try { return deps.resumable(w.dir, liveIds) } catch { return [] } })
  const drafts = (() => { try { return deps.drafts() } catch { return [] } })()
  const raw: RawState = { prs, issues, worktrees, deployments,
    sessions: [...live, ...resumable], drafts }
  return { items: buildWorkItems(raw), generatedAt: new Date().toISOString() }
}

// Production wiring across all configured repos
export function liveDeps(): Deps {
  return {
    prs: async () => (await Promise.all(config.repos.map(r => fetchPrs(r.dir, r.githubRepo ?? '')))).flat(),
    issues: async () => (await Promise.all(config.repos.map(r => fetchIssues(r.dir, r.githubRepo ?? '')))).flat(),
    worktrees: async () => (await Promise.all(config.repos.map(r => fetchWorktrees(r.dir)))).flat(),
    deployments: fetchDeployments,
    sessions: fetchAgents,
    resumable: listResumableSessions,
    drafts: () => config.repos.flatMap(r => r.draftsDir ? readDrafts(r.draftsDir) : []),
  }
}

let cache: Snapshot = { items: [], generatedAt: new Date(0).toISOString() }
export const getCache = () => cache
export async function refresh() { cache = await collectState(liveDeps()) }
export function startPolling() {
  refresh().catch(() => {})
  setInterval(() => refresh().catch(() => {}), config.pollIntervalMs)
}
```

- [ ] **Step 3: Wire `server/src/server.ts`**

```ts
import express from 'express'
import { getCache, startPolling } from './state.js'

const PORT = Number(process.env.PORT ?? 4317)
export const app = express()

app.get('/api/health', (_req, res) => res.json({ ok: true }))
app.get('/api/state', (_req, res) => res.json(getCache()))

if (process.env.NODE_ENV !== 'test') {
  startPolling()
  app.listen(PORT, () => console.log(`[flightdeck] server on :${PORT}`))
}
```

- [ ] **Step 4: Run test → PASS; manual smoke**

```bash
npx vitest run test/state.test.ts
# manual: from repo root
npm run dev   # then in another shell:
curl -s localhost:4317/api/state | head -c 400
git add -A && git commit -m "feat: state orchestrator + GET /api/state (poll + cache + fault-tolerant)"
```

---

## Task 9: Frontend — board, cards, attention lane, counts

**Goal:** The glanceable SPA — a header with stage counts, a "Needs my attention" lane, and kanban columns by stage with one card per work item (title, badges, links to PR / deployment / issue). Auto-refreshes by polling `/api/state`.

**Files:**
- Create: `web/src/types.ts`, `web/src/api.ts`, `web/src/components/Board.tsx`, `web/src/components/Card.tsx`, `web/src/components/AttentionLane.tsx`, `web/src/components/Badge.tsx`, `web/src/styles.css`
- Modify: `web/src/App.tsx`, `web/src/main.tsx`

**Acceptance Criteria:**
- [ ] Polls `/api/state` every 8s; renders columns for each stage that has items
- [ ] Card shows title, stage badges, and links: "PR #N" (pr.url), "▶ open" (deployment.url, only if serverUp), issue link
- [ ] Attention lane lists items with any `attention` flag, with a human label per flag; empty lane hidden
- [ ] Header shows counts: total + per key stage + "needs me"
- [ ] Color encodes attention (red), waiting (amber), healthy/ready (green), idle (grey) via CSS classes

**Verify:** `npm run dev`, open `localhost:4316`, see the live board; `npx vitest run -w web` passes a Card render test

**Steps:**

- [ ] **Step 1: `web/src/types.ts`** — copy the `WorkItem`/`Stage`/`AttentionFlag`/sub-types from `server/src/types.ts` (frontend mirror; keep in sync manually for v1).

- [ ] **Step 2: `web/src/api.ts`**

```ts
import type { WorkItem } from './types'
export interface Snapshot { items: WorkItem[]; generatedAt: string }
export async function fetchState(): Promise<Snapshot> {
  const r = await fetch('/api/state')
  if (!r.ok) throw new Error(`state ${r.status}`)
  return r.json()
}
```

- [ ] **Step 3: `web/src/components/Badge.tsx`**

```tsx
import type { Stage } from '../types'
const LABEL: Record<Stage, string> = {
  drafting: 'Drafting', draft_reviewed: 'Reviewed', posted: 'Posted',
  in_progress: 'In progress', deployed: 'Deployed', pr_out: 'PR out',
  review_activity: 'Review', merged: 'Merged',
}
export function Badge({ stage }: { stage: Stage }) {
  return <span className={`badge badge-${stage}`}>{LABEL[stage]}</span>
}
```

- [ ] **Step 4: `web/src/components/Card.tsx`**

```tsx
import type { WorkItem } from '../types'
import { Badge } from './Badge'

export function Card({ item }: { item: WorkItem }) {
  const attn = item.attention.length > 0
  return (
    <div className={`card${attn ? ' card-attn' : ''}`}>
      <div className="card-title">{item.title}</div>
      <div className="card-badges">{item.badges.map(b => <Badge key={b} stage={b} />)}</div>
      <div className="card-links">
        {item.pr && <a href={item.pr.url} target="_blank" rel="noreferrer">PR #{item.pr.number}</a>}
        {item.deployment?.serverUp && item.deployment.url &&
          <a className="link-live" href={item.deployment.url} target="_blank" rel="noreferrer">▶ open</a>}
        {item.issue && <a href={item.issue.url} target="_blank" rel="noreferrer">#{item.issue.number}</a>}
        {item.sessions.some(s => s.status === 'running') && <span className="dot-running" title="agent running" />}
      </div>
    </div>
  )
}
```

- [ ] **Step 5: `web/src/components/AttentionLane.tsx`**

```tsx
import type { WorkItem, AttentionFlag } from '../types'
import { Card } from './Card'

const REASON: Record<AttentionFlag, string> = {
  review_changes_requested: 'Changes requested', review_requested_from_me: 'Review requested from you',
  checks_failing: 'CI failing', pr_approved_ready: 'Approved — ready to merge',
  deployment_down: 'Deployment down',
}
export function AttentionLane({ items }: { items: WorkItem[] }) {
  const needs = items.filter(i => i.attention.length > 0)
  if (needs.length === 0) return null
  return (
    <section className="lane lane-attn">
      <h2>Needs my attention <span className="count">{needs.length}</span></h2>
      <div className="lane-cards">
        {needs.map(i => (
          <div key={i.id} className="attn-row">
            <Card item={i} />
            <ul className="attn-reasons">{i.attention.map(a => <li key={a}>{REASON[a]}</li>)}</ul>
          </div>
        ))}
      </div>
    </section>
  )
}
```

- [ ] **Step 6: `web/src/components/Board.tsx`**

```tsx
import type { WorkItem, Stage } from '../types'
import { Card } from './Card'

const COLUMNS: Stage[] = ['drafting','draft_reviewed','posted','in_progress','deployed','pr_out','review_activity','merged']
const TITLE: Record<Stage, string> = {
  drafting: 'Drafting', draft_reviewed: 'Reviewed', posted: 'Posted', in_progress: 'In progress',
  deployed: 'Deployed', pr_out: 'PR out', review_activity: 'Review', merged: 'Merged',
}
export function Board({ items }: { items: WorkItem[] }) {
  const cols = COLUMNS.map(s => ({ s, list: items.filter(i => i.stage === s) })).filter(c => c.list.length)
  return (
    <div className="board">
      {cols.map(({ s, list }) => (
        <div key={s} className="column">
          <h3>{TITLE[s]} <span className="count">{list.length}</span></h3>
          {list.map(i => <Card key={i.id} item={i} />)}
        </div>
      ))}
    </div>
  )
}
```

- [ ] **Step 7: `web/src/App.tsx`**

```tsx
import { useEffect, useState } from 'react'
import { fetchState, type Snapshot } from './api'
import { Board } from './components/Board'
import { AttentionLane } from './components/AttentionLane'
import './styles.css'

export function App() {
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    let on = true
    const load = () => fetchState().then(s => on && setSnap(s)).catch(e => on && setErr(String(e)))
    load(); const id = setInterval(load, 8000)
    return () => { on = false; clearInterval(id) }
  }, [])
  if (err && !snap) return <div className="empty">Cannot reach server: {err}</div>
  if (!snap) return <div className="empty">Loading…</div>
  const items = snap.items
  const needs = items.filter(i => i.attention.length > 0).length
  return (
    <div className="app">
      <header className="topbar">
        <h1>Flightdeck</h1>
        <div className="counts">
          <span>{items.length} items</span>
          <span className="needs">{needs} need me</span>
          <span className="ts">updated {new Date(snap.generatedAt).toLocaleTimeString()}</span>
        </div>
      </header>
      <AttentionLane items={items} />
      <Board items={items} />
    </div>
  )
}
```

- [ ] **Step 8: `web/src/styles.css`** (modern, glanceable; color = meaning)

```css
:root { --bg:#0f1115; --panel:#171a21; --line:#262b36; --text:#e6e9ef; --muted:#8b93a3;
  --red:#ef4444; --amber:#f59e0b; --green:#22c55e; --grey:#6b7280; --blue:#3b82f6; }
* { box-sizing: border-box; }
body { margin:0; background:var(--bg); color:var(--text);
  font:14px/1.4 -apple-system,Segoe UI,Roboto,sans-serif; }
.topbar { display:flex; align-items:baseline; gap:1rem; padding:.75rem 1rem; border-bottom:1px solid var(--line); }
.topbar h1 { font-size:1rem; margin:0; letter-spacing:.5px; }
.counts { display:flex; gap:1rem; color:var(--muted); }
.counts .needs { color:var(--red); font-weight:600; }
.board { display:flex; gap:.75rem; padding:1rem; overflow-x:auto; align-items:flex-start; }
.column { background:var(--panel); border:1px solid var(--line); border-radius:10px;
  min-width:260px; padding:.5rem; }
.column h3 { font-size:.8rem; text-transform:uppercase; color:var(--muted); margin:.25rem .25rem .5rem; }
.count { background:var(--line); border-radius:999px; padding:0 .4rem; margin-left:.25rem; font-size:.75rem; }
.card { background:#1d212b; border:1px solid var(--line); border-left:3px solid var(--grey);
  border-radius:8px; padding:.5rem .6rem; margin-bottom:.5rem; }
.card-attn { border-left-color:var(--red); }
.card-title { font-weight:600; margin-bottom:.35rem; }
.card-badges { display:flex; flex-wrap:wrap; gap:.25rem; margin-bottom:.35rem; }
.badge { font-size:.7rem; padding:.05rem .4rem; border-radius:999px; background:var(--line); color:var(--text); }
.badge-deployed { background:rgba(34,197,94,.18); color:var(--green); }
.badge-pr_out { background:rgba(59,130,246,.18); color:var(--blue); }
.badge-review_activity { background:rgba(245,158,11,.18); color:var(--amber); }
.card-links { display:flex; gap:.6rem; align-items:center; font-size:.8rem; }
.card-links a { color:var(--blue); text-decoration:none; }
.link-live { color:var(--green) !important; font-weight:600; }
.dot-running { width:8px; height:8px; border-radius:50%; background:var(--green);
  display:inline-block; box-shadow:0 0 0 0 rgba(34,197,94,.6); animation:pulse 1.6s infinite; }
@keyframes pulse { 70%{box-shadow:0 0 0 6px rgba(34,197,94,0)} }
.lane-attn { margin:1rem; padding:.75rem; border:1px solid var(--red); border-radius:10px;
  background:rgba(239,68,68,.06); }
.lane-attn h2 { font-size:.85rem; margin:0 0 .5rem; color:var(--red); }
.lane-cards { display:flex; flex-wrap:wrap; gap:.75rem; }
.attn-row { min-width:260px; }
.attn-reasons { margin:.25rem 0 0; padding-left:1rem; color:var(--amber); font-size:.78rem; }
.empty { padding:2rem; color:var(--muted); }
```

- [ ] **Step 9: Card render test `web/test/card.test.tsx`** (jsdom)

Add `environment: 'jsdom'` need: install `jsdom` + set `web/vitest.config.ts`:
```ts
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
export default defineConfig({ plugins:[react()], test:{ environment:'jsdom' } })
```
Add deps `@testing-library/react`, `jsdom` to `web` devDependencies. Test:
```tsx
import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { Card } from '../src/components/Card'

describe('Card', () => {
  it('shows title, a PR link, and a live link when server is up', () => {
    render(<Card item={{ id:'1', title:'My item', stage:'pr_out',
      badges:['in_progress','deployed','pr_out'], attention:['checks_failing'],
      pr:{ number:150, url:'https://gh/pr/150', title:'My item', isDraft:false,
        reviewDecision:'', checks:'failing', headRefName:'b', mine:true, reviewRequestedFromMe:false },
      deployment:{ dir:'d', branch:'b', port:9000, db:'x', dbExists:true, serverUp:true,
        url:'http://localhost:9001' }, sessions:[] }} />)
    expect(screen.getByText('My item')).toBeTruthy()
    expect(screen.getByText('PR #150')).toBeTruthy()
    expect(screen.getByText('▶ open')).toBeTruthy()
  })
})
```

- [ ] **Step 10: Run web tests → PASS; visual smoke; commit**

```bash
npm install
npx vitest run -w web
npm run dev   # open http://localhost:4316
git add -A && git commit -m "feat: SPA board, cards, attention lane, counts, auto-refresh"
```

---

## Task 10: README runbook + end-to-end verification

**Goal:** Document how to run Flightdeck and verify the whole board renders against your real environment.

**Files:**
- Modify: `README.md` (add a "Run it" section)
- Create: `docs/RUNBOOK.md`

**Acceptance Criteria:**
- [ ] `RUNBOOK.md` documents: prerequisites (`gh` authed, `claude` on PATH, MMGIS checkout present), `npm install`, `npm run dev`, and the two URLs
- [ ] A manual end-to-end check passes: with your real worktrees, `/api/state` returns items and the board shows your open PRs (incl. #150/#155 family), worktree-derived in-progress items, and any running agent dots

**Verify:** `npm run dev`; open `localhost:4316`; confirm at least one real PR card, one deployment link (start a deployment via the MMGIS skill to see ▶ open go live), and an agent dot for a running session.

**Steps:**

- [ ] **Step 1: Write `docs/RUNBOOK.md`**

````markdown
# Running Flightdeck

## Prerequisites
- `gh` authenticated (`gh auth status`)
- `claude` on PATH (`claude agents --json` works)
- MMGIS checked out at `~/github/MMGIS` (provides `list.sh` + issue drafts)

## Run
```bash
npm install
npm run dev
```
- API: http://localhost:4317/api/state
- Board: http://localhost:4316

## Notes
- Deployment ▶ open links appear only when that deployment's server is **up**
  (start one with the MMGIS deployment skill).
- Agent dots reflect `claude agents --json` (running sessions); resumable
  sessions are read from `~/.claude/projects/`.
````

- [ ] **Step 2: Manual end-to-end verification** (record results in the commit message)

```bash
npm run dev
curl -s localhost:4317/api/state | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{const s=JSON.parse(d);console.log("items:",s.items.length);console.log("withPR:",s.items.filter(i=>i.pr).length);console.log("needsMe:",s.items.filter(i=>i.attention.length).length)})'
```
Expected: nonzero `items`, `withPR` ≥ your open PR count, board renders.

- [ ] **Step 3: Commit**

```bash
git add -A && git commit -m "docs: runbook + v1 end-to-end verification notes"
```

---

## Self-review notes (done while writing)

- **Spec coverage:** drafting→merged stages (Tasks 6,7,9), deployment links (4,9), PR + review-awaiting (2,7,9), worktree mapping (3,7), agent observe + session↔worktree + resumable list (5,7,9), "needs my attention" lane (7,9), counts/glanceable UI (9). Embedded launch/resume terminal is explicitly **milestone 2**, not covered here (matches design §8). 
- **Type consistency:** `WorkItem`/`Stage`/`AttentionFlag`/`SessionRef`/`DeploymentInfo` defined once in Task 1 and used verbatim in Tasks 2–9; frontend mirrors them in Task 9 Step 1 (manual sync noted).
- **No placeholders:** every code step contains real code; fixtures are captured from live commands with a documented stand-in fallback.
- **Known soft spot (flagged, not hidden):** the correlator's no-PR draft↔worktree↔issue joins are a first pass; Task 7's note + milestone-2 open item call this out. The branch-keyed happy path is test-pinned.

## Milestone 2 (not in this plan — for reference)
Live hook push (`POST /hooks` from Claude Code `http` hooks) + transcript-staleness watchdog; embedded `node-pty`+`xterm.js` terminal with **launch** + `claude --resume <uuid>`; front-matter migration of existing MMGIS `STATUS.md`; multi-repo expansion beyond MMGIS.
