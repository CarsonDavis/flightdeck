import { readdirSync, readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import type { DraftInfo } from '../types.js'

const VALID = new Set(['drafting', 'draft_reviewed', 'posted'])

function parseFrontMatter(text: string): { fm: Record<string, string>; body: string } {
  if (!text.startsWith('---\n')) return { fm: {}, body: text }
  const end = text.indexOf('\n---', 4)
  if (end === -1) return { fm: {}, body: text }
  const fm: Record<string, string> = {}
  for (const line of text.slice(4, end).split('\n')) {
    const m = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/)
    if (m) fm[m[1]] = m[2].trim()
  }
  return { fm, body: text.slice(end + 4) }
}

export function readDrafts(draftsDir: string): DraftInfo[] {
  if (!existsSync(draftsDir)) return []
  return readdirSync(draftsDir)
    .filter(f => f.endsWith('.md') && f.toLowerCase() !== 'status.md')
    .map(f => {
      const text = readFileSync(path.join(draftsDir, f), 'utf8')
      const { fm, body } = parseFrontMatter(text)
      const heading = body.match(/^#\s+(.+)$/m)?.[1]?.trim()
      const stage = (VALID.has(fm.stage) ? fm.stage : 'drafting') as DraftInfo['stage']
      const issueNumber = fm.issue ? Number(fm.issue) : undefined
      return { file: f, title: heading ?? f, stage, issueNumber, body: body.trim() }
    })
}
