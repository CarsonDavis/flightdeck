import { readdirSync, statSync, readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { run } from '../exec.js'
import { config } from '../config.js'
import type { SessionRef } from '../types.js'

export function encodeCwd(dir: string): string {
  // strip a trailing slash first, else `/x/MMGIS/` -> `-x-MMGIS-` misses the real
  // `-x-MMGIS` project folder and the worktree shows zero resumable sessions.
  return dir.replace(/\/+$/, '').replace(/\//g, '-')
}

export interface LiveAgent { sessionId: string; cwd: string; status: 'running' }

export function parseAgents(json: string): LiveAgent[] {
  return (JSON.parse(json || '[]') as any[]).map(a => ({
    sessionId: a.sessionId, cwd: a.cwd, status: 'running' as const,
  }))
}

// ---- transcript scanning -------------------------------------------------
// A session is attributed to the worktree whose files it actually operates on,
// NOT the directory it was launched from. (You sit in the main checkout and aim
// terminals at different worktrees; launch-dir would mis-file them all together.)

function pathsInToolUse(input: any): string[] {
  if (!input || typeof input !== 'object') return []
  const out: string[] = []
  for (const k of ['file_path', 'path', 'notebook_path']) {
    if (typeof input[k] === 'string') out.push(input[k])
  }
  if (Array.isArray(input.edits)) for (const e of input.edits)
    if (typeof e?.file_path === 'string') out.push(e.file_path)
  return out
}

// Which "place" does an absolute path belong to: a known worktree (preferred,
// longest match) or, failing that, the `~/<user>/github/<repo>` it sits under.
function bucketFor(p: string, worktreeDirs: string[]): { wt: boolean; key: string } | null {
  let best: string | null = null
  for (const d of worktreeDirs) {
    if ((p === d || p.startsWith(d + '/')) && (!best || d.length > best.length)) best = d
  }
  if (best) return { wt: true, key: best }
  const m = p.match(/^(\/[^/]+\/[^/]+\/github\/[^/]+)/)
  if (m) return { wt: false, key: m[1] }
  return null
}

interface ScanResult { ownerDir: string | null; label?: string }
const scanCache = new Map<string, { stamp: string; result: ScanResult }>()

export function scanTranscript(file: string, worktreeDirs: string[]): ScanResult {
  let stamp = ''
  try { const s = statSync(file); stamp = `${s.mtimeMs}:${s.size}` } catch { return { ownerDir: null } }
  const cached = scanCache.get(file)
  if (cached && cached.stamp === stamp) return cached.result

  const counts = new Map<string, { wt: boolean; n: number }>()
  let label: string | undefined
  try {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!line.trim()) continue
      let o: any
      try { o = JSON.parse(line) } catch { continue }
      const content = o?.message?.content ?? o?.content
      // first real user message → label
      if (label === undefined && o?.type === 'user' && !o.isMeta && !o.isCompactSummary) {
        const t = typeof content === 'string' ? content
          : Array.isArray(content) ? content.find((c: any) => c.type === 'text')?.text : undefined
        if (t) { const s = String(t).trim(); if (!s.startsWith('<command-') && !s.startsWith('<local-command')) label = s.slice(0, 80) }
      }
      // count file operations
      if (Array.isArray(content)) for (const block of content) {
        if (block?.type !== 'tool_use') continue
        for (const p of pathsInToolUse(block.input)) {
          const b = bucketFor(p, worktreeDirs)
          if (!b) continue
          const cur = counts.get(b.key) ?? { wt: b.wt, n: 0 }
          cur.n++; counts.set(b.key, cur)
        }
      }
    }
  } catch { /* unreadable transcript */ }

  // A session belongs to a worktree only if it actually operated on that
  // worktree's files. No file ops anywhere we track → not attributable (this is
  // a pure-conversation session — "how big is a hippo skull?" — that merely ran
  // in the main checkout; we deliberately do NOT fall back to the launch dir, or
  // every ad-hoc chat would pile onto `development`).
  let ownerDir: string | null = null
  if (counts.size > 0) {
    const [topKey, top] = [...counts.entries()].sort((a, b) => b[1].n - a[1].n)[0]
    ownerDir = top.wt ? topKey : null   // dominated by a non-MMGIS repo → not ours
  }
  const result: ScanResult = { ownerDir, label }
  scanCache.set(file, { stamp, result })
  return result
}

// Collect every session that BELONGS to one of the MMGIS worktrees, scanning the
// project folders of all of them (a session launched from the main checkout but
// working on worktree B lives under the main checkout's folder).
export function collectSessions(worktreeDirs: string[], liveIds: Set<string>): SessionRef[] {
  const out: SessionRef[] = []
  for (const launchDir of worktreeDirs) {
    const projDir = path.join(config.claudeProjectsDir, encodeCwd(launchDir))
    if (!existsSync(projDir)) continue
    for (const f of readdirSync(projDir)) {
      if (!f.endsWith('.jsonl')) continue
      const full = path.join(projDir, f)
      const { ownerDir, label } = scanTranscript(full, worktreeDirs)
      if (!ownerDir) continue   // unattributable / dominated by another repo
      const sessionId = f.replace(/\.jsonl$/, '')
      out.push({
        sessionId, cwd: launchDir, ownerDir,
        status: liveIds.has(sessionId) ? 'running' : 'resumable',
        label, lastActive: statSync(full).mtime.toISOString(),
      })
    }
  }
  return out.sort((a, b) => (b.lastActive ?? '').localeCompare(a.lastActive ?? ''))
}

export async function fetchLiveAgents(): Promise<LiveAgent[]> {
  const r = await run('claude', ['agents', '--json'])
  return r.ok ? parseAgents(r.stdout) : []
}
