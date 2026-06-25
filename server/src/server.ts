import express from 'express'
import { getCache, startPolling } from './state.js'

const PORT = Number(process.env.PORT ?? 4317)
export const app = express()

app.get('/api/health', (_req, res) => { res.json({ ok: true }) })
app.get('/api/state', (_req, res) => { res.json(getCache()) })

if (process.env.NODE_ENV !== 'test') {
  startPolling()
  app.listen(PORT, () => console.log(`[flightdeck] server on :${PORT}`))
}
