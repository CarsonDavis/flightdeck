import { useEffect, useRef } from 'react'
import { Terminal as XTerm } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'

export interface TermTarget { cwd: string; session: string; label: string }

export function Terminal({ target, onClose }: { target: TermTarget; onClose: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null)

  // Esc closes the terminal (the top overlay) — capture-phase + stopPropagation
  // so it doesn't also trigger the Modal's Esc handler underneath.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose() }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  useEffect(() => {
    const term = new XTerm({
      fontSize: 13, cursorBlink: true,
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
      theme: { background: '#0f1115', foreground: '#e6e9ef', cursor: '#e6e9ef' },
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(hostRef.current!)

    const params = new URLSearchParams({ cwd: target.cwd, session: target.session })
    const proto = location.protocol === 'https:' ? 'wss' : 'ws'
    const ws = new WebSocket(`${proto}://${location.host}/api/terminal?${params.toString()}`)

    const sendResize = () => {
      try { fit.fit() } catch { /* not laid out yet */ }
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: 'r', cols: term.cols, rows: term.rows }))
    }

    ws.onopen = () => { requestAnimationFrame(sendResize); term.focus() }
    ws.onmessage = e => { if (typeof e.data === 'string') term.write(e.data) }
    ws.onclose = () => term.write('\r\n\x1b[90m[session ended — close to return]\x1b[0m\r\n')
    ws.onerror = () => term.write('\r\n\x1b[31m[connection error]\x1b[0m\r\n')

    const dataSub = term.onData(d => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: 'i', d })) })
    window.addEventListener('resize', sendResize)

    return () => {
      window.removeEventListener('resize', sendResize)
      dataSub.dispose()
      try { ws.close() } catch { /* noop */ }
      term.dispose()
    }
  }, [target.cwd, target.session])

  return (
    <div className="terminal-overlay" onClick={onClose}>
      <div className="terminal-window" onClick={e => e.stopPropagation()}>
        <header className="terminal-head">
          <span className="terminal-label">{target.label}</span>
          <span className="terminal-cwd">{target.cwd}</span>
          <button className="modal-x" onClick={onClose} aria-label="Close">×</button>
        </header>
        <div className="terminal-host" ref={hostRef} />
      </div>
    </div>
  )
}
