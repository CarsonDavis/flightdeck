import { describe, it, expect } from 'vitest'
import { buildWorkItems } from '../src/correlate.js'
import type { RawState } from '../src/types.js'

const raw: RawState = {
  prs: [{ number: 150, title: 'jsdom', headRefName: 'tests-jsdom',
    isDraft: false, reviewDecision: 'CHANGES_REQUESTED', checks: 'failing',
    url: 'https://github.com/x/y/pull/150', mine: true, reviewRequestedFromMe: false, state: 'OPEN' }],
  issues: [{ number: 148, title: 'jsdom env', url: 'https://github.com/x/y/issues/148' }],
  worktrees: [{ dir: '/Users/cdavis/github/MMGIS-tests-jsdom', branch: 'tests-jsdom' }],
  deployments: [{ dir: 'MMGIS-tests-jsdom', branch: 'tests-jsdom', port: 9000,
    db: 'mmgis_x', dbExists: true, serverUp: true, url: 'http://localhost:9001' }],
  sessions: [{ sessionId: 'abc', cwd: '/Users/cdavis/github/MMGIS-tests-jsdom', status: 'running' }],
  drafts: [{ file: '2026-06-16-jsdom.md', title: 'jsdom env', stage: 'posted', issueNumber: 148 }],
  mergedBranches: [],
  allPrs: [],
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

describe('buildWorkItems — merged / stale worktrees', () => {
  it('marks a merged branch as merged (not in_progress) and treats a down deployment as not deployed', () => {
    const items = buildWorkItems({
      prs: [], issues: [],
      worktrees: [{ dir: '/Users/cdavis/github/MMGIS-lean-pr-01', branch: 'lean/pr-01-foundation' }],
      deployments: [{ dir: 'MMGIS-lean-pr-01', branch: 'lean/pr-01-foundation', port: 9000,
        db: 'd', dbExists: true, serverUp: false, url: 'http://localhost:9001' }],
      sessions: [], drafts: [],
      mergedBranches: ['lean/pr-01-foundation'],
      allPrs: [{ number: 129, title: 'Lean 1/13', headRefName: 'lean/pr-01-foundation',
        isDraft: false, reviewDecision: '', checks: 'none',
        url: 'https://github.com/x/y/pull/129', mine: false, reviewRequestedFromMe: false,
        state: 'MERGED' }],
    })
    const it0 = items.find(i => i.worktree?.branch === 'lean/pr-01-foundation')!
    expect(it0.stage).toBe('merged')
    expect(it0.badges).not.toContain('in_progress')
    expect(it0.badges).not.toContain('deployed')   // server down → not "deployed"
    expect(it0.badges).not.toContain('pr_out')     // a merged PR is not "PR out"
    expect(it0.badges).toContain('merged')
    expect(it0.pr?.number).toBe(129)               // merged PR is linkable
  })
})
