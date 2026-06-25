import { describe, it, expect } from 'vitest'
import { app } from '../src/server.js'

describe('health', () => {
  it('returns ok', async () => {
    const server = app.listen(0)
    const { port } = server.address() as any
    const res = await fetch(`http://localhost:${port}/api/health`)
    const body = await res.json()
    await new Promise((r) => server.close(r))
    expect(body).toEqual({ ok: true })
  })
})
