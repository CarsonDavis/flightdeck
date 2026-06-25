import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { readDrafts } from '../src/collectors/drafts.js'

let dir: string
beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'fd-drafts-'))
  writeFileSync(path.join(dir, '2026-06-16-a.md'),
    '---\nstage: draft_reviewed\nissue: 156\n---\n# Title A\n\nbody')
  writeFileSync(path.join(dir, '2026-06-17-b.md'), '# Title B\n\nno front matter')
  writeFileSync(path.join(dir, 'STATUS.md'), '# Issue draft status')
})
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('readDrafts', () => {
  it('parses front matter and defaults', () => {
    const d = readDrafts(dir).sort((a, b) => a.file.localeCompare(b.file))
    expect(d).toHaveLength(2)
    expect(d[0]).toMatchObject({ title: 'Title A', stage: 'draft_reviewed', issueNumber: 156 })
    expect(d[1]).toMatchObject({ title: 'Title B', stage: 'drafting' })
  })
})
