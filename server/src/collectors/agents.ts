import { readdirSync, statSync, openSync, readSync, closeSync, existsSync } from 'node:fs'
import path from 'node:path'
import { run } from '../exec.js'
import { config } from '../config.js'
import type { SessionRef } from '../types.js'

export function encodeCwd(dir: string): string {
  return dir.replace(/\//g, '-')
}

export function parseAgents(json: string): SessionRef[] {
  return (JSON.parse(json || '[]') as any[]).map(a => ({
    sessionId: a.sessionId, cwd: a.cwd, status: 'running' as const,
  }))
}

// Read only the head of a transcript — the first user message is at the top, and
// transcripts can be many MB, so never read them whole.
function readHead(file: string, bytes = 65536): string {
  const fd = openSync(file, 'r')
  try {
    const buf = Buffer.alloc(bytes)
    const n = readSync(fd, buf, 0, bytes, 0)
    return buf.toString('utf8', 0, n)
  } finally { closeSync(fd) }
}

function firstUserMessage(file: string): string | undefined {
  try {
    const head = readHead(file)
    // drop a trailing partial line so JSON.parse doesn't choke on a cut-off record
    const lines = head.split('\n').slice(0, -1)
    for (const line of lines) {
      if (!line.trim()) continue
      const o = JSON.parse(line)
      const content = o?.message?.content ?? o?.content
      if (o?.type === 'user' && typeof content === 'string') return content.slice(0, 80)
      if (o?.type === 'user' && Array.isArray(content)) {
        const t = content.find((c: any) => c.type === 'text')?.text
        if (t) return String(t).slice(0, 80)
      }
    }
  } catch { /* ignore unreadable transcript */ }
  return undefined
}

export function listResumableSessions(dir: string, liveIds: Set<string>): SessionRef[] {
  const projDir = path.join(config.claudeProjectsDir, encodeCwd(dir))
  if (!existsSync(projDir)) return []
  return readdirSync(projDir)
    .filter(f => f.endsWith('.jsonl'))
    .map(f => {
      const full = path.join(projDir, f)
      const sessionId = f.replace(/\.jsonl$/, '')
      return {
        sessionId, cwd: dir, status: 'resumable' as const,
        label: firstUserMessage(full),
        lastActive: statSync(full).mtime.toISOString(),
      }
    })
    .filter(s => !liveIds.has(s.sessionId))
    .sort((a, b) => (b.lastActive ?? '').localeCompare(a.lastActive ?? ''))
}

export async function fetchAgents(): Promise<SessionRef[]> {
  const r = await run('claude', ['agents', '--json'])
  return r.ok ? parseAgents(r.stdout) : []
}
