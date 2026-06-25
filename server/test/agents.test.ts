import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { parseAgents, encodeCwd } from '../src/collectors/agents.js'

const json = readFileSync(new URL('./fixtures/agents.json', import.meta.url), 'utf8')

describe('agents', () => {
  it('encodeCwd turns slashes into dashes', () => {
    expect(encodeCwd('/Users/cdavis/github/MMGIS')).toBe('-Users-cdavis-github-MMGIS')
  })
  it('parseAgents marks sessions running and keeps cwd/status', () => {
    const s = parseAgents(json)
    expect(s).toHaveLength(2)
    expect(s[0]).toMatchObject({ sessionId: '9384c161-5a3b-472d-bb85-fa55b79ce8f2',
      cwd: '/Users/cdavis/github/MMGIS', status: 'running' })
  })
})
