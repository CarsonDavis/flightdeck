import { readdirSync, statSync, readFileSync, existsSync } from 'node:fs'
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

function firstUserMessage(file: string): string | undefined {
  try {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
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
