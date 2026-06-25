import { useEffect, useState } from 'react'
import { fetchState, type Snapshot } from './api'
import { Board } from './components/Board'
import { AttentionLane } from './components/AttentionLane'
import './styles.css'

export function App() {
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    let on = true
    const load = () => fetchState().then(s => on && setSnap(s)).catch(e => on && setErr(String(e)))
    load(); const id = setInterval(load, 8000)
    return () => { on = false; clearInterval(id) }
  }, [])
  if (err && !snap) return <div className="empty">Cannot reach server: {err}</div>
  if (!snap) return <div className="empty">Loading…</div>
  const items = snap.items
  const needs = items.filter(i => i.attention.length > 0).length
  return (
    <div className="app">
      <header className="topbar">
        <h1>Flightdeck</h1>
        <div className="counts">
          <span>{items.length} items</span>
          <span className="needs">{needs} need me</span>
          <span className="ts">updated {new Date(snap.generatedAt).toLocaleTimeString()}</span>
        </div>
      </header>
      <AttentionLane items={items} />
      <Board items={items} />
    </div>
  )
}
