import path from 'node:path'
import type {
  RawState, WorkItem, Stage, AttentionFlag, PrInfo,
} from './types.js'

const ORDER: Stage[] = ['drafting','draft_reviewed','posted','in_progress','deployed','pr_out','review_activity','merged']
const furthest = (stages: Stage[]): Stage =>
  stages.reduce((a, b) => (ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a), 'drafting')

function deriveBadges(i: Partial<WorkItem>, draftStage: Stage | undefined, merged: boolean): Stage[] {
  const b = new Set<Stage>()
  if (draftStage) b.add(draftStage)
  if (i.issue) b.add('posted')
  // a worktree on a merged branch is finished, not in progress
  if (i.worktree && !merged) b.add('in_progress')
  // "deployed" means the server is actually serving, not merely configured
  if (i.deployment?.serverUp) b.add('deployed')
  if (i.pr && i.pr.state === 'OPEN') {
    b.add('pr_out')
    if (i.pr.reviewDecision === 'CHANGES_REQUESTED' || i.pr.reviewDecision === 'APPROVED')
      b.add('review_activity')
  }
  if (merged) b.add('merged')
  return ORDER.filter(s => b.has(s))
}

function deriveAttention(pr?: PrInfo): AttentionFlag[] {
  const a: AttentionFlag[] = []
  if (pr?.mine && pr.reviewDecision === 'CHANGES_REQUESTED') a.push('review_changes_requested')
  if (pr?.reviewRequestedFromMe) a.push('review_requested_from_me')
  if (pr?.mine && pr.checks === 'failing') a.push('checks_failing')
  if (pr?.mine && pr.reviewDecision === 'APPROVED' && !pr.isDraft) a.push('pr_approved_ready')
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

  // Attach a merged/closed PR link to worktree items with no open PR, so finished
  // work is still clickable. Prefer a MERGED PR, else the highest-numbered one.
  const prByBranch = new Map<string, typeof raw.allPrs[number]>()
  for (const p of raw.allPrs) {
    const cur = prByBranch.get(p.headRefName)
    if (!cur || (p.state === 'MERGED' && cur.state !== 'MERGED') || p.number > cur.number)
      prByBranch.set(p.headRefName, p)
  }
  for (const w of byBranch.values()) {
    if (w.worktree && !w.pr) {
      const p = prByBranch.get(w.worktree.branch)
      if (p) w.pr = p
    }
  }

  const merged = new Set(raw.mergedBranches)
  const items = [...byBranch.values()]
  for (const w of items) {
    const draftStage = (w as any)._draftStage as Stage | undefined
    const isMerged = !!w.worktree && merged.has(w.worktree.branch)
    w.badges = deriveBadges(w, draftStage, isMerged)
    w.stage = furthest(w.badges.length ? w.badges : [draftStage ?? 'drafting'])
    w.attention = deriveAttention(w.pr)
    delete (w as any)._draftStage
  }
  return items
}
