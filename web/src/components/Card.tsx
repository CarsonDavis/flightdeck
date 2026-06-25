import type { WorkItem } from '../types'
import { Badge } from './Badge'

export function Card({ item }: { item: WorkItem }) {
  const attn = item.attention.length > 0
  return (
    <div className={`card${attn ? ' card-attn' : ''}`}>
      <div className="card-title">{item.title}</div>
      <div className="card-badges">{item.badges.map(b => <Badge key={b} stage={b} />)}</div>
      <div className="card-links">
        {item.pr && <a href={item.pr.url} target="_blank" rel="noreferrer">PR #{item.pr.number}</a>}
        {item.deployment?.serverUp && item.deployment.url &&
          <a className="link-live" href={item.deployment.url} target="_blank" rel="noreferrer">▶ open</a>}
        {item.issue && <a href={item.issue.url} target="_blank" rel="noreferrer">#{item.issue.number}</a>}
        {item.sessions.some(s => s.status === 'running') && <span className="dot-running" title="agent running" />}
      </div>
    </div>
  )
}
