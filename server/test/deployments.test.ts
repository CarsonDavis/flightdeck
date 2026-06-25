import { describe, it, expect } from 'vitest'
import { parseDeployments } from '../src/collectors/deployments.js'

const sample = `DIR                        BRANCH                         PORT   DB                     DB?      SERVER
MMGIS                      development                    8888   mmgis                  yes      down
MMGIS-issue-skill          feature/issue-skill            9028   mmgis_issue_skill      yes      up
MMGIS-lean-gating          lean/capability-gating         -      -                      no       down`

describe('parseDeployments', () => {
  const d = parseDeployments(sample)
  it('parses rows and computes dashboard url (port+1)', () => {
    expect(d[0]).toMatchObject({ dir: 'MMGIS', port: 8888, dbExists: true, serverUp: false,
      url: 'http://localhost:8889' })
    expect(d[1].serverUp).toBe(true)
  })
  it('handles missing port/db', () => {
    expect(d[2]).toMatchObject({ port: null, db: null, dbExists: false, url: null })
  })
})
