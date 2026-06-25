import express from 'express'

const PORT = Number(process.env.PORT ?? 4317)
export const app = express()

app.get('/api/health', (_req, res) => { res.json({ ok: true }) })

if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => console.log(`[flightdeck] server on :${PORT}`))
}
