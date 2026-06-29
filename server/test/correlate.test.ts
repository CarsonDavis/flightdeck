import { describe, it, expect } from 'vitest'
import { buildWorkItems } from '../src/correlate.js'
import type { RawState } from '../src/types.js'

const raw: RawState = {
  prs: [{ number: 150, title: 'jsdom', headRefName: 'tests-jsdom',
    isDraft: false, reviewDecision: 'CHANGES_REQUESTED', checks: 'failing',
    url: 'https://github.com/x/y/pull/150', mine: true, reviewRequestedFromMe: false, state: 'OPEN', linkedIssues: [] }],
  issues: [{ number: 148, title: 'jsdom env', url: 'https://github.com/x/y/issues/148' }],
  worktrees: [{ dir: '/Users/cdavis/github/MMGIS-tests-jsdom', branch: 'tests-jsdom' }],
  deployments: [{ dir: 'MMGIS-tests-jsdom', branch: 'tests-jsdom', port: 9000,
    db: 'mmgis_x', dbExists: true, serverUp: true, url: 'http://localhost:9001' }],
  sessions: [{ sessionId: 'abc', cwd: '/Users/cdavis/github/MMGIS-tests-jsdom',
    ownerDir: '/Users/cdavis/github/MMGIS-tests-jsdom', status: 'running' }],
  drafts: [{ file: '2026-06-16-jsdom.md', title: 'jsdom env', stage: 'posted', issueNumber: 148 }],
  mergedBranches: [],
  allPrs: [],
  defaultBranches: [],
  branchIssues: {},
}

describe('buildWorkItems', () => {
  const items = buildWorkItems(raw)
  it('joins pr+worktree+deployment+session+draft into one item', () => {
    const it0 = items.find(i => i.pr?.number === 150)!
    expect(it0.worktree?.branch).toBe('tests-jsdom')
    expect(it0.deployment?.url).toBe('http://localhost:9001')
    expect(it0.sessions.some(s => s.status === 'running')).toBe(true)
  })
  it('derives furthest stage = review_activity (changes requested) with concurrent badges', () => {
    const it0 = items.find(i => i.pr?.number === 150)!
    // CHANGES_REQUESTED ranks above pr_out, so the item lives in the Review column,
    // while still carrying badges for every concurrent state it occupies.
    expect(it0.stage).toBe('review_activity')
    expect(it0.badges).toEqual(expect.arrayContaining(['in_progress', 'deployed', 'pr_out', 'review_activity']))
  })
  it('flags attention for changes-requested + failing checks, but NOT for a down deployment', () => {
    const it0 = items.find(i => i.pr?.number === 150)!
    expect(it0.attention).toEqual(expect.arrayContaining(
      ['review_changes_requested', 'checks_failing']))
    // a down deployment is the resting state, not an alert — must not flood the lane
    expect(it0.attention).not.toContain('deployment_down')
  })
})

describe('buildWorkItems — draft ↔ issue dedup', () => {
  const base = { prs: [], worktrees: [], deployments: [], sessions: [],
    mergedBranches: [], allPrs: [], defaultBranches: [], branchIssues: {} }
  it('collapses a draft into its posted issue (title match) and keeps unposted drafts standalone', () => {
    const items = buildWorkItems({
      ...base,
      issues: [{ number: 148, title: 'jsdom env', url: 'https://github.com/x/y/issues/148' }],
      drafts: [
        { file: 'a.md', title: 'jsdom env', stage: 'drafting' },          // matches #148 → no card
        { file: 'b.md', title: 'Some unposted idea', stage: 'drafting' }, // no match → drafting card
      ],
    })
    expect(items.find(i => i.id === 'draft-a.md')).toBeUndefined()
    expect(items.filter(i => i.stage === 'posted')).toHaveLength(1)
    const standalone = items.find(i => i.id === 'draft-b.md')!
    expect(standalone.stage).toBe('drafting')
  })
  it('honors front-matter issue number even when titles differ', () => {
    const items = buildWorkItems({
      ...base,
      issues: [{ number: 148, title: 'Run unit tests in jsdom', url: 'u' }],
      drafts: [{ file: 'a.md', title: 'totally different wording', stage: 'posted', issueNumber: 148 }],
    })
    expect(items.find(i => i.id === 'draft-a.md')).toBeUndefined()
  })
})

describe('buildWorkItems — issue ↔ PR collapse', () => {
  it('collapses an issue into the PR that closes it (one card, both links, PR column)', () => {
    const items = buildWorkItems({
      worktrees: [{ dir: '/Users/cdavis/github/MMGIS-x', branch: 'feat/x' }],
      prs: [{ number: 200, title: 'Feature X', headRefName: 'feat/x', isDraft: false,
        reviewDecision: '', checks: 'none', url: 'https://github.com/x/y/pull/200',
        mine: true, reviewRequestedFromMe: false, state: 'OPEN', linkedIssues: [42] }],
      issues: [{ number: 42, title: 'Do feature X', url: 'https://github.com/x/y/issues/42' }],
      deployments: [], sessions: [], drafts: [], mergedBranches: [], allPrs: [], defaultBranches: [], branchIssues: {},
    })
    // exactly one card, not two (no standalone issue-42 item)
    expect(items.find(i => i.id === 'issue-42')).toBeUndefined()
    const it0 = items.find(i => i.pr?.number === 200)!
    expect(it0.issue?.number).toBe(42)        // both links present on the one card
    expect(it0.stage).toBe('pr_out')          // lives in the PR column
    expect(it0.badges).toEqual(expect.arrayContaining(['posted', 'in_progress', 'pr_out']))
  })
})

describe('buildWorkItems — branch ↔ issue link (gh issue develop)', () => {
  it('attaches a linked-branch issue to its worktree and makes no standalone issue card', () => {
    const items = buildWorkItems({
      prs: [], allPrs: [], deployments: [], sessions: [], drafts: [],
      mergedBranches: [], defaultBranches: [],
      worktrees: [{ dir: '/Users/cdavis/github/MMGIS-x', branch: 'feat/x' }],
      issues: [{ number: 42, title: 'Do X', url: 'https://github.com/x/y/issues/42' }],
      branchIssues: { 'feat/x': { number: 42, title: 'Do X', url: 'https://github.com/x/y/issues/42' } },
    })
    expect(items.find(i => i.id === 'issue-42')).toBeUndefined()   // no duplicate
    const it0 = items.find(i => i.worktree?.branch === 'feat/x')!
    expect(it0.issue?.number).toBe(42)         // issue shown on the worktree card
    expect(it0.badges).toEqual(expect.arrayContaining(['posted', 'in_progress']))
  })
})

describe('buildWorkItems — feature/NNN- branch convention join', () => {
  it('collapses an issue onto a worktree whose branch encodes its number', () => {
    const items = buildWorkItems({
      prs: [], allPrs: [], deployments: [], sessions: [], drafts: [],
      mergedBranches: [], defaultBranches: [], branchIssues: {},
      worktrees: [{ dir: '/Users/cdavis/github/MMGIS-143', branch: 'feature/143-share-screenshot-api' }],
      issues: [{ number: 143, title: 'Core: share-link API', url: 'https://github.com/x/y/issues/143' }],
    })
    expect(items.find(i => i.id === 'issue-143')).toBeUndefined()   // no duplicate
    const it0 = items.find(i => i.worktree?.branch === 'feature/143-share-screenshot-api')!
    expect(it0.issue?.number).toBe(143)
  })
  it('does NOT mis-parse lean/pr-01 as issue 1, and only links when the issue exists', () => {
    const items = buildWorkItems({
      prs: [], allPrs: [], deployments: [], sessions: [], drafts: [],
      mergedBranches: [], defaultBranches: [], branchIssues: {},
      worktrees: [
        { dir: '/a', branch: 'lean/pr-01-foundation' },          // must not become issue 1
        { dir: '/b', branch: 'feature/999-not-a-real-issue' },   // 999 not in issues → no link
      ],
      issues: [{ number: 1, title: 'unrelated', url: 'u' }],
    })
    expect(items.find(i => i.worktree?.branch === 'lean/pr-01-foundation')!.issue).toBeUndefined()
    expect(items.find(i => i.worktree?.branch === 'feature/999-not-a-real-issue')!.issue).toBeUndefined()
    expect(items.find(i => i.id === 'issue-1')).toBeTruthy()       // stays standalone
  })
})

describe('buildWorkItems — isMine (my work vs review request)', () => {
  const base = { prs: [], issues: [], deployments: [], sessions: [], drafts: [],
    mergedBranches: [], allPrs: [], defaultBranches: [], branchIssues: {}, worktrees: [] }
  const pr = (over: any) => ({ number: 1, title: 't', headRefName: 'b', isDraft: false,
    reviewDecision: '' as const, checks: 'none' as const, url: 'u', state: 'OPEN' as const,
    linkedIssues: [], mine: false, reviewRequestedFromMe: false, ...over })
  it('a PR I created is mine', () => {
    const items = buildWorkItems({ ...base, prs: [pr({ headRefName: 'mine', mine: true })] })
    expect(items.find(i => i.pr?.headRefName === 'mine')!.isMine).toBe(true)
  })
  it('a PR where I am only a requested reviewer is NOT mine', () => {
    const items = buildWorkItems({ ...base,
      prs: [pr({ headRefName: 'theirs', mine: false, reviewRequestedFromMe: true })] })
    const it0 = items.find(i => i.pr?.headRefName === 'theirs')!
    expect(it0.isMine).toBe(false)
    expect(it0.attention).toContain('review_requested_from_me')   // still surfaces (in the lane)
  })
  it('a worktree (no PR) is mine', () => {
    const items = buildWorkItems({ ...base,
      worktrees: [{ dir: '/x', branch: 'feat/y' }] })
    expect(items.find(i => i.worktree?.branch === 'feat/y')!.isMine).toBe(true)
  })
})

describe('buildWorkItems — merged / stale worktrees', () => {
  it('marks a merged branch as merged (not in_progress) and treats a down deployment as not deployed', () => {
    const items = buildWorkItems({
      prs: [], issues: [],
      worktrees: [{ dir: '/Users/cdavis/github/MMGIS-lean-pr-01', branch: 'lean/pr-01-foundation' }],
      deployments: [{ dir: 'MMGIS-lean-pr-01', branch: 'lean/pr-01-foundation', port: 9000,
        db: 'd', dbExists: true, serverUp: false, url: 'http://localhost:9001' }],
      sessions: [], drafts: [],
      mergedBranches: ['lean/pr-01-foundation'],
      defaultBranches: [], branchIssues: {},
      allPrs: [{ number: 129, title: 'Lean 1/13', headRefName: 'lean/pr-01-foundation',
        isDraft: false, reviewDecision: '', checks: 'none',
        url: 'https://github.com/x/y/pull/129', mine: false, reviewRequestedFromMe: false,
        state: 'MERGED', linkedIssues: [] }],
    })
    const it0 = items.find(i => i.worktree?.branch === 'lean/pr-01-foundation')!
    expect(it0.stage).toBe('merged')
    expect(it0.badges).not.toContain('in_progress')
    expect(it0.badges).not.toContain('deployed')   // server down → not "deployed"
    expect(it0.badges).not.toContain('pr_out')     // a merged PR is not "PR out"
    expect(it0.badges).toContain('merged')
    expect(it0.pr?.number).toBe(129)               // merged PR is linkable
  })

  it('treats a squash-merged PR as merged even when local git does not (empty mergedBranches)', () => {
    const items = buildWorkItems({
      prs: [], issues: [], deployments: [], sessions: [], drafts: [],
      worktrees: [{ dir: '/Users/cdavis/github/MMGIS-issue-skill', branch: 'feature/issue-skill' }],
      mergedBranches: [],   // squash merge: branch tip is NOT an ancestor of development
      defaultBranches: [], branchIssues: {},
      allPrs: [{ number: 117, title: 'Issue skill', headRefName: 'feature/issue-skill',
        isDraft: false, reviewDecision: '', checks: 'none',
        url: 'https://github.com/x/y/pull/117', mine: false, reviewRequestedFromMe: false,
        state: 'MERGED', linkedIssues: [] }],
    })
    const it0 = items.find(i => i.worktree?.branch === 'feature/issue-skill')!
    expect(it0.stage).toBe('merged')
    expect(it0.badges).not.toContain('in_progress')
  })

  it('does NOT mark the default-branch checkout as in_progress (it is the trunk)', () => {
    const items = buildWorkItems({
      prs: [], issues: [], deployments: [], sessions: [], drafts: [],
      mergedBranches: [], allPrs: [], branchIssues: {},
      worktrees: [{ dir: '/Users/cdavis/github/MMGIS', branch: 'development' }],
      defaultBranches: ['development'],
    })
    const it0 = items.find(i => i.worktree?.branch === 'development')!
    expect(it0.badges).not.toContain('in_progress')
  })

  it('keeps two detached-HEAD worktrees as separate items (no clobber)', () => {
    const items = buildWorkItems({
      prs: [], issues: [], deployments: [], sessions: [], drafts: [],
      mergedBranches: [], allPrs: [], defaultBranches: [], branchIssues: {},
      worktrees: [
        { dir: '/Users/cdavis/github/A', branch: '(detached)' },
        { dir: '/Users/cdavis/github/B', branch: '(detached)' },
      ],
    })
    const detached = items.filter(i => i.worktree)
    expect(detached).toHaveLength(2)
    expect(new Set(detached.map(i => i.worktree!.dir)).size).toBe(2)
  })
})
