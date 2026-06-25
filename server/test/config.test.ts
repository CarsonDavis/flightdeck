import { describe, it, expect } from 'vitest'
import { config } from '../src/config.js'

describe('config', () => {
  it('defaults to MMGIS with a drafts dir', () => {
    const mmgis = config.repos.find(r => r.name === 'MMGIS')
    expect(mmgis).toBeTruthy()
    expect(mmgis!.draftsDir).toMatch(/superpowers\/issues$/)
    expect(mmgis!.githubRepo).toBe('NASA-IMPACT/MMGIS')
  })
})
