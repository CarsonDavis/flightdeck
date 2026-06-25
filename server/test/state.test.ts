import { describe, it, expect } from 'vitest'
import { collectState } from '../src/state.js'

describe('collectState', () => {
  it('correlates injected fakes and survives a throwing collector', async () => {
    const snap = await collectState({
      prs: async () => [{ number: 1, title: 'P', headRefName: 'b', isDraft: false,
        reviewDecision: '', checks: 'none', url: 'u', mine: true, reviewRequestedFromMe: false, state: 'OPEN', linkedIssues: [] }],
      issues: async () => [],
      worktrees: async () => [{ dir: '/x/repo-b', branch: 'b' }],
      deployments: async () => { throw new Error('list.sh missing') },
      liveAgents: async () => [],
      sessions: () => [],
      drafts: () => [],
      mergedBranches: async () => [],
      allPrs: async () => [],
      defaultBranches: () => [],
      branchIssues: async () => ({}),
    })
    expect(snap.items.find(i => i.pr?.number === 1)).toBeTruthy()
    expect(snap.generatedAt).toBeTruthy()
  })
})
