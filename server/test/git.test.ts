import { describe, it, expect } from 'vitest'
import { parseWorktrees, parseMergedBranches } from '../src/collectors/git.js'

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

describe('parseMergedBranches', () => {
  // `git branch --merged development` output: * current, + in-a-worktree, plain
  const sample = `  feature/old
* development
+ lean/pr-01-foundation
+ lean/pr-02-sidecar-proxy
`
  it('lists merged branches, stripping markers and excluding the default branch', () => {
    const m = parseMergedBranches(sample, 'development')
    expect(m).toEqual(['feature/old', 'lean/pr-01-foundation', 'lean/pr-02-sidecar-proxy'])
    expect(m).not.toContain('development')
  })
})
