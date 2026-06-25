import { config } from './config.js'
import { buildWorkItems } from './correlate.js'
import { fetchPrs, fetchIssues, fetchAllPrs, fetchLinkedBranches } from './collectors/github.js'
import { fetchWorktrees, fetchMergedBranches } from './collectors/git.js'
import { fetchDeployments } from './collectors/deployments.js'
import { fetchLiveAgents, collectSessions } from './collectors/agents.js'
import { readDrafts } from './collectors/drafts.js'
import type { WorkItem, RawState, SessionRef, WorktreeInfo } from './types.js'
import type { LiveAgent } from './collectors/agents.js'

export interface Snapshot { items: WorkItem[]; generatedAt: string }

export interface Deps {
  prs(): Promise<RawState['prs']>; issues(): Promise<RawState['issues']>
  worktrees(): Promise<WorktreeInfo[]>; deployments(): Promise<RawState['deployments']>
  liveAgents(): Promise<LiveAgent[]>
  sessions(worktreeDirs: string[], liveIds: Set<string>): SessionRef[]
  drafts(): RawState['drafts']
  mergedBranches(): Promise<string[]>
  allPrs(): Promise<RawState['allPrs']>
  defaultBranches(): string[]
  branchIssues(): Promise<RawState['branchIssues']>
}

const safe = async <T>(fn: () => Promise<T>, fallback: T): Promise<T> => {
  try { return await fn() } catch { return fallback }
}

export async function collectState(deps: Deps): Promise<Snapshot> {
  const [prs, issues, worktrees, deployments, live, mergedBranches, allPrs, branchIssues] = await Promise.all([
    safe(deps.prs, []), safe(deps.issues, []), safe(deps.worktrees, []),
    safe(deps.deployments, []), safe(deps.liveAgents, []), safe(deps.mergedBranches, []),
    safe(deps.allPrs, []), safe(deps.branchIssues, {}),
  ])
  const liveIds = new Set(live.map(s => s.sessionId))
  // sessions are attributed to the worktree whose files they touch (see agents.ts)
  const sessions = (() => { try { return deps.sessions(worktrees.map(w => w.dir), liveIds) } catch { return [] } })()
  const drafts = (() => { try { return deps.drafts() } catch { return [] } })()
  const defaultBranches = (() => { try { return deps.defaultBranches() } catch { return [] } })()
  const raw: RawState = { prs, issues, worktrees, deployments,
    sessions, drafts, mergedBranches, allPrs, defaultBranches, branchIssues }
  return { items: buildWorkItems(raw), generatedAt: new Date().toISOString() }
}

// Production wiring across all configured repos
export function liveDeps(): Deps {
  return {
    prs: async () => (await Promise.all(config.repos.map(r => fetchPrs(r.dir, r.githubRepo ?? '')))).flat(),
    issues: async () => (await Promise.all(config.repos.map(r => fetchIssues(r.dir, r.githubRepo ?? '')))).flat(),
    worktrees: async () => (await Promise.all(config.repos.map(r => fetchWorktrees(r.dir)))).flat(),
    mergedBranches: async () => (await Promise.all(config.repos.map(r => fetchMergedBranches(r.dir, r.defaultBranch)))).flat(),
    allPrs: async () => (await Promise.all(config.repos.map(r => fetchAllPrs(r.dir, r.githubRepo ?? '')))).flat(),
    branchIssues: async () => Object.assign({}, ...await Promise.all(config.repos.map(r => fetchLinkedBranches(r.dir, r.githubRepo ?? '')))),
    deployments: fetchDeployments,
    liveAgents: fetchLiveAgents,
    sessions: collectSessions,
    drafts: () => config.repos.flatMap(r => r.draftsDir ? readDrafts(r.draftsDir) : []),
    defaultBranches: () => config.repos.map(r => r.defaultBranch),
  }
}

let cache: Snapshot = { items: [], generatedAt: new Date(0).toISOString() }
export const getCache = () => cache
export async function refresh() { cache = await collectState(liveDeps()) }
export function startPolling() {
  refresh().catch(() => {})
  setInterval(() => refresh().catch(() => {}), config.pollIntervalMs)
}
