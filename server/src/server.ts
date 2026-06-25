import express from 'express'
import { getCache, startPolling } from './state.js'
import { attachTerminal } from './terminal.js'

const PORT = Number(process.env.PORT ?? 4317)
export const app = express()

app.get('/api/health', (_req, res) => { res.json({ ok: true }) })
app.get('/api/state', (_req, res) => { res.json(getCache()) })

if (process.env.NODE_ENV !== 'test') {
  startPolling()
  // Bind to loopback only: the /api/terminal WebSocket spawns an interactive
  // `claude` (arbitrary command execution as this user). Binding to 0.0.0.0 would
  // expose that to anyone on the LAN. This is a personal local tool.
  const server = app.listen(PORT, '127.0.0.1', () => console.log(`[flightdeck] server on http://127.0.0.1:${PORT}`))
  attachTerminal(server)
}
