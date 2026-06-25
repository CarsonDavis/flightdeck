import { describe, it, expect, afterEach } from 'vitest'
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { parseAgents, encodeCwd, scanTranscript } from '../src/collectors/agents.js'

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

describe('scanTranscript — label + file-based attribution', () => {
  let dir: string
  afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }) })
  const WT = ['/Users/cdavis/github/MMGIS', '/Users/cdavis/github/MMGIS-card-plugin']
  const write = (lines: object[]) => {
    dir = mkdtempSync(path.join(tmpdir(), 'fd-tx-'))
    const f = path.join(dir, 's.jsonl')
    writeFileSync(f, lines.map(l => JSON.stringify(l)).join('\n') + '\n')
    return f
  }
  const edit = (p: string) => ({ type: 'assistant', message: { content: [
    { type: 'tool_use', name: 'Edit', input: { file_path: p } }] } })

  it('labels from the first real user message, skipping meta/caveat turns', () => {
    const f = write([
      { type: 'user', isMeta: true, message: { content: '<local-command-caveat>Caveat …</local-command-caveat>' } },
      { type: 'user', message: { content: '<command-name>/login</command-name>' } },
      { type: 'user', message: { content: 'how big is a large hippo skull?' } },
    ])
    expect(scanTranscript(f, WT).label).toBe('how big is a large hippo skull?')
  })

  it('attributes a session launched in the main checkout to the worktree it actually edits', () => {
    const f = write([
      { type: 'user', message: { content: 'work on the card plugin' } },
      edit('/Users/cdavis/github/MMGIS-card-plugin/src/A.tsx'),
      edit('/Users/cdavis/github/MMGIS-card-plugin/src/B.tsx'),
      edit('/Users/cdavis/github/MMGIS/AGENTS.md'),
    ])
    // launched from the main checkout, but card-plugin files dominate
    expect(scanTranscript(f, WT).ownerDir)
      .toBe('/Users/cdavis/github/MMGIS-card-plugin')
  })

  it('returns null when work is dominated by a non-MMGIS repo (excluded from the board)', () => {
    const f = write([
      { type: 'user', message: { content: 'build the dashboard' } },
      edit('/Users/cdavis/github/flightdeck/server/src/x.ts'),
      edit('/Users/cdavis/github/flightdeck/web/src/y.tsx'),
      edit('/Users/cdavis/github/MMGIS/AGENTS.md'),
    ])
    expect(scanTranscript(f, WT).ownerDir).toBeNull()
  })

  it('is unattributable (null) when the session touched no tracked files (pure chat)', () => {
    const f = write([{ type: 'user', message: { content: 'how big is a large hippo skull?' } }])
    // deliberately NOT attributed to the launch worktree — otherwise every ad-hoc
    // chat run in the main checkout would pile onto `development`.
    expect(scanTranscript(f, WT).ownerDir).toBeNull()
  })
})
