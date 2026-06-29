import { useCallback, useEffect, useState } from 'react'
import { fetchState, type Snapshot } from './api'
import { Board } from './components/Board'
import { AttentionLane } from './components/AttentionLane'
import { Modal } from './components/Modal'
import { Terminal, type TermTarget } from './components/Terminal'
import type { WorkItem } from './types'
import './styles.css'

type Filter = 'active' | 'all'

export function App() {
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('active')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [terminal, setTerminal] = useState<TermTarget | null>(null)
  // all hooks must run unconditionally, before any early return below
  useEffect(() => {
    let on = true
    const load = () => fetchState().then(s => on && setSnap(s)).catch(e => on && setErr(String(e)))
    load(); const id = setInterval(load, 8000)
    return () => { on = false; clearInterval(id) }
  }, [])
  const closeModal = useCallback(() => setSelectedId(null), [])
  if (err && !snap) return <div className="empty">Cannot reach server: {err}</div>
  if (!snap) return <div className="empty">Loading…</div>
  const all = snap.items
  const doneCount = all.filter(i => i.stage === 'merged').length
  // "Active" = things I'm working on or reviewing; hide finished (merged) work.
  const items = filter === 'active' ? all.filter(i => i.stage !== 'merged') : all
  // board columns show only MY work; review-requested PRs surface in the lane only
  const boardItems = items.filter(i => i.isMine)
  const needs = items.filter(i => i.attention.length > 0).length
  // resolve against the freshest data each poll; modal closes if the item disappears
  const selected: WorkItem | undefined = selectedId ? all.find(i => i.id === selectedId) : undefined
  const open = (i: WorkItem) => setSelectedId(i.id)
  return (
    <div className="app">
      <header className="topbar">
        <h1>Flightdeck</h1>
        <div className="filter">
          <button className={filter === 'active' ? 'on' : ''} onClick={() => setFilter('active')}>Active</button>
          <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>All</button>
        </div>
        <div className="counts">
          <span>{boardItems.length} shown</span>
          <span className="needs">{needs} need me</span>
          {doneCount > 0 && <span className="done">{doneCount} done</span>}
          <span className="ts">updated {new Date(snap.generatedAt).toLocaleTimeString()}</span>
        </div>
      </header>
      <AttentionLane items={items} onOpen={open} onOpenTerminal={setTerminal} />
      {/* the attention lane is a highlight/summary — items still render in their
          normal stage column too (intentional duplicate, by request) */}
      <Board items={boardItems} onOpen={open} onOpenTerminal={setTerminal} />
      {selected && <Modal item={selected} onClose={closeModal} onOpenTerminal={setTerminal} />}
      {terminal && <Terminal target={terminal} onClose={() => setTerminal(null)} />}
    </div>
  )
}
