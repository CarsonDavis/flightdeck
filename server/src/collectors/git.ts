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
