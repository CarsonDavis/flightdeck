import { run } from '../exec.js'
import type { PrInfo, IssueInfo, ChecksState } from '../types.js'

// Parse closing keywords from a PR body — "Closes #12", "fixes #3", "resolved #9".
// This is the link the dashboard collapses issue↔PR cards on; it works for
// stacked PRs too (GitHub's native closingIssuesReferences only registers when a
// PR targets the default branch). Agents are told to include it (see AGENTS.md).
export function parseClosingIssues(body?: string): number[] {
  if (!body) return []
  const out = new Set<number>()
  const re = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#(\d+)/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(body))) out.add(Number(m[1]))
  return [...out]
}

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
    // `gh pr status` can surface a just-merged/closed PR for the current branch;
    // trust its real state instead of assuming OPEN.
    state: (raw.state ?? 'OPEN') as PrInfo['state'],
    body: raw.body ?? undefined,
    linkedIssues: parseClosingIssues(raw.body),
  }
}

// Lighter PR records (any state) used only to attach a link to merged/closed work
// by branch — no review/check data needed.
export function parseAllPrs(json: string, repo: string): PrInfo[] {
  return (JSON.parse(json || '[]') as any[]).map(r => ({
    number: r.number, title: r.title, headRefName: r.headRefName,
    isDraft: !!r.isDraft, reviewDecision: '' as const, checks: 'none' as const,
    url: `https://github.com/${repo}/pull/${r.number}`,
    mine: false, reviewRequestedFromMe: false,
    state: (r.state ?? 'OPEN') as PrInfo['state'],
    body: r.body ?? undefined,
    linkedIssues: parseClosingIssues(r.body),
  }))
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
    body: r.body ?? undefined,
  }))
}

export async function fetchPrs(repoDir: string, repo: string): Promise<PrInfo[]> {
  const r = await run('gh', ['pr', 'status', '--json',
    'number,title,headRefName,isDraft,reviewDecision,statusCheckRollup,state,body'], repoDir)
  return r.ok ? parseGhStatus(r.stdout, repo) : []
}

export async function fetchAllPrs(repoDir: string, repo: string): Promise<PrInfo[]> {
  const r = await run('gh', ['pr', 'list', '--state', 'all', '--limit', '200',
    '--json', 'number,title,headRefName,isDraft,state,body'], repoDir)
  return r.ok ? parseAllPrs(r.stdout, repo) : []
}

export async function fetchIssues(repoDir: string, repo: string): Promise<IssueInfo[]> {
  const r = await run('gh', ['issue', 'list', '--assignee', '@me', '--state', 'open',
    '--limit', '50', '--json', 'number,title,body'], repoDir)
  return r.ok ? parseGhIssues(r.stdout, repo) : []
}
