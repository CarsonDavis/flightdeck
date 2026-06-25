import type { WorkItem } from '../types'
import { Badge } from './Badge'
import type { TermTarget } from './Terminal'

export function Card({ item, onOpen, onOpenTerminal }: {
  item: WorkItem
  onOpen?: (i: WorkItem) => void
  onOpenTerminal?: (t: TermTarget) => void
}) {
  const attn = item.attention.length > 0
  const stop = (e: React.MouseEvent) => e.stopPropagation()  // let controls work without opening the modal
  const running = item.sessions.filter(s => s.status === 'running').length
  const resumable = item.sessions.filter(s => s.status === 'resumable').length
  const wt = item.worktree
  return (
    <div className={`card${attn ? ' card-attn' : ''}${onOpen ? ' card-click' : ''}`}
      onClick={onOpen ? () => onOpen(item) : undefined}>
      <div className="card-title">{item.title}</div>
      <div className="card-badges">{item.badges.map(b => <Badge key={b} stage={b} />)}</div>
      <div className="card-links">
        {item.pr && <a href={item.pr.url} target="_blank" rel="noreferrer" onClick={stop}>PR #{item.pr.number}</a>}
        {item.deployment?.serverUp && item.deployment.url &&
          <a className="link-live" href={item.deployment.url} target="_blank" rel="noreferrer" onClick={stop}>▶ open</a>}
        {item.issue && <a href={item.issue.url} target="_blank" rel="noreferrer" onClick={stop}>#{item.issue.number}</a>}

        {/* session summary — click opens the modal (to pick which to resume) */}
        {(running > 0 || resumable > 0) && (
          <span className="card-sessions" title={`${running} running, ${resumable} resumable`}>
            {running > 0 && <><span className="dot-running" />{running}</>}
            {resumable > 0 && <span className="sess-resumable">⟳{resumable}</span>}
          </span>
        )}

        {/* spawn a fresh session in this worktree, straight from the card */}
        {wt && onOpenTerminal && (
          <button className="card-spawn" title={`New Claude session in ${wt.branch}`}
            onClick={e => { stop(e); onOpenTerminal({ cwd: wt.dir, session: 'new', label: `new · ${wt.branch}` }) }}>
            ＋ session
          </button>
        )}
      </div>
    </div>
  )
}
