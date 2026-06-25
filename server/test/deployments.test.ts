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

  it('parses a row where a long branch overflows its column (only one space before port)', () => {
    // real case: list.sh left-pads to fixed width, but a long branch fills the
    // column leaving a single space — a \s{2,} split would corrupt every field.
    const overflow = `DIR                        BRANCH                         PORT   DB                     DB?      SERVER
MMGIS-lean-integration     lean/integration-check 9018   mmgis_lean_integration yes      up`
    const r = parseDeployments(overflow)
    expect(r[0]).toMatchObject({ dir: 'MMGIS-lean-integration', branch: 'lean/integration-check',
      port: 9018, db: 'mmgis_lean_integration', dbExists: true, serverUp: true,
      url: 'http://localhost:9019' })
  })
})
