import path from 'node:path'
import type {
  RawState, WorkItem, Stage, AttentionFlag, PrInfo,
} from './types.js'

const ORDER: Stage[] = ['drafting','draft_reviewed','posted','in_progress','deployed','pr_out','review_activity','merged']
const furthest = (stages: Stage[]): Stage =>
  stages.reduce((a, b) => (ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a), 'drafting')

function deriveBadges(i: Partial<WorkItem>, draftStage: Stage | undefined,
  merged: boolean, isDefaultBranch: boolean): Stage[] {
  const b = new Set<Stage>()
  if (draftStage) b.add(draftStage)
  if (i.issue) b.add('posted')
  // a worktree is "in progress" only if it's real feature work: not merged, and
  // not the repo's trunk (the default-branch checkout is the integration branch,
  // not active work).
  if (i.worktree && !merged && !isDefaultBranch) b.add('in_progress')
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

// Issue number from the repo's documented branch convention `feature/NNN-slug`
// (AGENTS.md). Structured, not fuzzy — and only used when issue NNN actually
// exists. Won't match `lean/pr-01-...` (prefix isn't a number).
export function issueNumFromBranch(branch: string): number | undefined {
  const m = branch.match(/^(?:feature|feat|fix|hotfix)\/(\d+)-/)
  return m ? Number(m[1]) : undefined
}

export function buildWorkItems(raw: RawState): WorkItem[] {
  const byBranch = new Map<string, WorkItem>()
  const issueByNum = new Map(raw.issues.map(i => [i.number, i]))
  const ensure = (key: string): WorkItem => {
    let w = byBranch.get(key)
    if (!w) { w = { id: key, title: key, stage: 'drafting', badges: [], attention: [], isMine: false, sessions: [] }; byBranch.set(key, w) }
    return w
  }

  // worktrees are the spine for active work; key by branch, but never let a second
  // worktree clobber the first's (two detached HEADs both read "(detached)", and
  // two worktrees can share a branch) — fall back to keying by dir.
  const itemByDir = new Map<string, WorkItem>()
  for (const wt of raw.worktrees) {
    const taken = byBranch.get(wt.branch)?.worktree
    const key = (wt.branch === '(detached)' || taken) ? `wt-${wt.dir}` : wt.branch
    const w = ensure(key)
    w.worktree = wt
    w.title = wt.branch
    itemByDir.set(wt.dir, w)
    // Resolve the worktree's issue: the native `gh issue develop` link first,
    // else the documented `feature/NNN-slug` branch convention (only when issue
    // NNN actually exists). Either way it collapses the duplicate issue card.
    const linked = raw.branchIssues[wt.branch] ?? issueByNum.get(issueNumFromBranch(wt.branch) ?? -1)
    if (linked) w.issue = linked
  }
  for (const pr of raw.prs) {
    // key by branch (stable id): keeps an item's id constant when a PR first
    // appears, so an open modal/selection doesn't vanish on the next poll.
    const w = ensure(pr.headRefName)
    w.pr = pr; w.title = pr.title
  }
  for (const dep of raw.deployments) {
    // match deployment dir basename to a worktree dir basename
    const wt = raw.worktrees.find(t => path.basename(t.dir) === dep.dir)
    const w = wt && itemByDir.get(wt.dir)
    if (w) w.deployment = dep
  }
  for (const s of raw.sessions) {
    // sessions are pre-attributed (agents.ts) to the worktree whose files they
    // touch — attach by that ownerDir, not by where they were launched.
    const w = itemByDir.get(s.ownerDir)
    if (w) w.sessions.push(s)
  }
  // An issue is "claimed" by an item when (a) an open PR closes it ("Closes #N"
  // in the body / native link) or (b) a worktree's branch is linked to it. Either
  // way the issue is that item's work — attach it there (both links on one card)
  // instead of rendering a separate `posted` issue card.
  const claimedBy = new Map<number, WorkItem>()
  for (const w of byBranch.values()) {
    if (w.pr) for (const n of w.pr.linkedIssues) if (!claimedBy.has(n)) claimedBy.set(n, w)
    if (w.worktree && w.issue && !claimedBy.has(w.issue.number)) claimedBy.set(w.issue.number, w)
  }
  for (const issue of raw.issues) {
    const owner = claimedBy.get(issue.number)
    if (owner) { if (!owner.issue) owner.issue = issue }   // collapse onto the existing card
    else { const w = ensure(`issue-${issue.number}`); w.issue = issue; w.title = issue.title }
  }
  // Drafts: a draft that maps to a posted issue is the SAME work as that issue —
  // collapse it into the posted card instead of duplicating. Link by front-matter
  // `issue: N` (authoritative) and fall back to a normalized title match. Only
  // unposted drafts become their own drafting cards.
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
  const issueByTitle = new Map(raw.issues.map(i => [norm(i.title), i]))
  for (const d of raw.drafts) {
    const linked = (d.issueNumber ? issueByNum.get(d.issueNumber) : undefined)
      ?? issueByTitle.get(norm(d.title))
    if (linked) continue  // represented by the posted issue card — no duplicate
    const w = ensure(`draft-${d.file}`)
    w.title = d.title
    ;(w as any)._draftStage = d.stage
    ;(w as any)._draftBody = d.body
  }

  // Attach a merged/closed PR link to worktree items with no open PR, so finished
  // work is still clickable. Prefer a MERGED PR, else the highest-numbered one.
  const prByBranch = new Map<string, typeof raw.allPrs[number]>()
  for (const p of raw.allPrs) {
    const cur = prByBranch.get(p.headRefName)
    // Prefer a MERGED PR; among same merged-ness, prefer the higher number.
    // (The old `|| p.number > cur.number` let a later higher OPEN PR clobber a
    // MERGED one.)
    if (!cur || (cur.state !== 'MERGED' && (p.state === 'MERGED' || p.number > cur.number)))
      prByBranch.set(p.headRefName, p)
  }
  for (const w of byBranch.values()) {
    if (w.worktree && !w.pr) {
      const p = prByBranch.get(w.worktree.branch)
      if (p) w.pr = p
    }
  }

  const merged = new Set(raw.mergedBranches)
  const defaults = new Set(raw.defaultBranches)
  const items = [...byBranch.values()]
  for (const w of items) {
    const draftStage = (w as any)._draftStage as Stage | undefined
    // Merged if GitHub says the PR merged (authoritative — catches squash/rebase
    // merges that local `git branch --merged` can't detect) OR the branch is an
    // ancestor of the default branch locally (catches merges with no PR).
    const isMerged = w.pr?.state === 'MERGED' || (!!w.worktree && merged.has(w.worktree.branch))
    const isDefault = !!w.worktree && defaults.has(w.worktree.branch)
    w.badges = deriveBadges(w, draftStage, isMerged, isDefault)
    w.stage = furthest(w.badges.length ? w.badges : [draftStage ?? 'drafting'])
    w.attention = deriveAttention(w.pr)
    // "My work" = I have a worktree, my own PR, an assigned issue, or a draft.
    // A PR where I'm only a requested reviewer is NOT mine — it belongs in the
    // attention lane (review requested), never in the board's work columns.
    w.isMine = !!w.worktree || !!w.pr?.mine || !!w.issue || draftStage !== undefined
    w.body = w.issue?.body ?? w.pr?.body ?? (w as any)._draftBody
    delete (w as any)._draftStage
    delete (w as any)._draftBody
  }
  return items
}
