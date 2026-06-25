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

// Branch names fully merged into `defaultBranch` (i.e. finished work).
// Excludes the default branch itself and any detached-HEAD marker line.
export function parseMergedBranches(stdout: string, defaultBranch: string): string[] {
  return stdout.split('\n')
    .map(l => l.replace(/^[*+]?\s*/, '').trim())  // strip the *, +, and leading spaces git prints
    .filter(Boolean)
    .filter(b => !b.startsWith('(') && b !== defaultBranch)
}

export async function fetchMergedBranches(repoDir: string, defaultBranch: string): Promise<string[]> {
  const r = await run('git', ['branch', '--merged', defaultBranch], repoDir)
  return r.ok ? parseMergedBranches(r.stdout, defaultBranch) : []
}
