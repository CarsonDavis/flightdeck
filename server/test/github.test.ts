import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { parseGhStatus, parseGhIssues, parseAllPrs } from '../src/collectors/github.js'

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
  it('marks status PRs as OPEN', () => {
    expect(prs.every(p => p.state === 'OPEN')).toBe(true)
  })
})

describe('parseAllPrs', () => {
  it('carries PR state and builds urls for linking merged/closed work', () => {
    const all = parseAllPrs(
      '[{"number":129,"title":"Lean 1","headRefName":"lean/pr-01-foundation","isDraft":false,"state":"MERGED"}]',
      'NASA-IMPACT/MMGIS')
    expect(all[0]).toMatchObject({ number: 129, state: 'MERGED',
      url: 'https://github.com/NASA-IMPACT/MMGIS/pull/129', mine: false })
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
