import type { WorkItem, AttentionFlag } from '../types'
import { Card } from './Card'
import type { TermTarget } from './Terminal'

const REASON: Record<AttentionFlag, string> = {
  review_changes_requested: 'Changes requested', review_requested_from_me: 'Review requested from you',
  checks_failing: 'CI failing', pr_approved_ready: 'Approved — ready to merge',
}
export function AttentionLane({ items, onOpen, onOpenTerminal }: {
  items: WorkItem[]; onOpen: (i: WorkItem) => void; onOpenTerminal: (t: TermTarget) => void
}) {
  const needs = items.filter(i => i.attention.length > 0)
  if (needs.length === 0) return null
  return (
    <section className="lane lane-attn">
      <h2>Needs my attention <span className="count">{needs.length}</span></h2>
      <div className="lane-cards">
        {needs.map(i => (
          <div key={i.id} className="attn-row">
            <Card item={i} onOpen={onOpen} onOpenTerminal={onOpenTerminal} />
            <ul className="attn-reasons">{i.attention.map(a => <li key={a}>{REASON[a]}</li>)}</ul>
          </div>
        ))}
      </div>
    </section>
  )
}
