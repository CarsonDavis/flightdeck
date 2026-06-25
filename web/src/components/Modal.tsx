import { useEffect } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { WorkItem } from '../types'
import { Badge } from './Badge'
import type { TermTarget } from './Terminal'

export function Modal({ item, onClose, onOpenTerminal }:
  { item: WorkItem; onClose: () => void; onOpenTerminal: (t: TermTarget) => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const running = item.sessions.filter(s => s.status === 'running')
  const resumable = item.sessions.filter(s => s.status === 'resumable')

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <header className="modal-head">
          <div className="modal-titles">
            <h2>{item.title}</h2>
            <div className="card-badges">{item.badges.map(b => <Badge key={b} stage={b} />)}</div>
          </div>
          <button className="modal-x" onClick={onClose} aria-label="Close">×</button>
        </header>

        <div className="modal-links">
          {item.pr && <a href={item.pr.url} target="_blank" rel="noreferrer">PR #{item.pr.number} ({item.pr.state.toLowerCase()})</a>}
          {item.issue && <a href={item.issue.url} target="_blank" rel="noreferrer">Issue #{item.issue.number}</a>}
          {item.deployment?.serverUp && item.deployment.url &&
            <a className="link-live" href={item.deployment.url} target="_blank" rel="noreferrer">▶ open deployment</a>}
          {item.worktree && <span className="muted">{item.worktree.dir}</span>}
        </div>

        <div className="modal-body markdown">
          {item.body
            ? <ReactMarkdown remarkPlugins={[remarkGfm]}>{item.body}</ReactMarkdown>
            : <p className="muted">No description.</p>}
        </div>

        {(item.worktree || running.length > 0 || resumable.length > 0) && (
          <div className="modal-sessions">
            <div className="sessions-head">
              <h3>Agent sessions</h3>
              {item.worktree && (
                <button className="btn-new" onClick={() => onOpenTerminal({
                  cwd: item.worktree!.dir, session: 'new',
                  label: `new · ${item.worktree!.branch}`,
                })}>+ New session</button>
              )}
            </div>
            {[...running, ...resumable].map(s => (
              <div key={s.sessionId} className="session">
                {s.status === 'running'
                  ? <><span className="dot-running" /> running</>
                  : <span className="muted">resumable</span>}
                {' · '}<code>{s.sessionId.slice(0, 8)}</code>
                {s.label && <span className="session-label"> — {s.label}</span>}
                <button className="btn-resume" onClick={() => onOpenTerminal({
                  cwd: s.cwd, session: s.sessionId,
                  label: `resume · ${s.label ?? s.sessionId.slice(0, 8)}`,
                })}>Resume ▸</button>
              </div>
            ))}
            {running.length === 0 && resumable.length === 0 && (
              <p className="muted">No prior sessions for this worktree yet — start one above.</p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
