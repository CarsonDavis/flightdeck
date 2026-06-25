import { describe, it, expect, afterEach } from 'vitest'
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { parseAgents, encodeCwd, firstUserMessage } from '../src/collectors/agents.js'

const json = readFileSync(new URL('./fixtures/agents.json', import.meta.url), 'utf8')

describe('agents', () => {
  it('encodeCwd turns slashes into dashes', () => {
    expect(encodeCwd('/Users/cdavis/github/MMGIS')).toBe('-Users-cdavis-github-MMGIS')
  })
  it('encodeCwd strips a trailing slash so the project folder still resolves', () => {
    expect(encodeCwd('/Users/cdavis/github/MMGIS/')).toBe('-Users-cdavis-github-MMGIS')
  })
  it('parseAgents marks sessions running and keeps cwd/status', () => {
    const s = parseAgents(json)
    expect(s).toHaveLength(2)
    expect(s[0]).toMatchObject({ sessionId: '9384c161-5a3b-472d-bb85-fa55b79ce8f2',
      cwd: '/Users/cdavis/github/MMGIS', status: 'running' })
  })
})

describe('firstUserMessage', () => {
  let dir: string
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }) })
  const write = (lines: object[]) => {
    dir = mkdtempSync(path.join(tmpdir(), 'fd-tx-'))
    const f = path.join(dir, 's.jsonl')
    // append a final newline so the parser's drop-last-partial-line keeps real records
    writeFileSync(f, lines.map(l => JSON.stringify(l)).join('\n') + '\n')
    return f
  }
  it('skips meta caveat turns and returns the real first user message', () => {
    const f = write([
      { type: 'user', isMeta: true, message: { content: '<local-command-caveat>Caveat: …</local-command-caveat>' } },
      { type: 'user', message: { content: 'how big is a large hippo skull?' } },
    ])
    expect(firstUserMessage(f)).toBe('how big is a large hippo skull?')
  })
  it('skips a <command-name> turn too', () => {
    const f = write([
      { type: 'user', message: { content: '<command-name>/login</command-name>' } },
      { type: 'user', message: { content: 'real prompt here' } },
    ])
    expect(firstUserMessage(f)).toBe('real prompt here')
  })
})
