import type { WorkItem, Stage } from '../types'
import { Card } from './Card'
import type { TermTarget } from './Terminal'

const COLUMNS: Stage[] = ['drafting','draft_reviewed','posted','in_progress','deployed','pr_out','review_activity','merged']
const TITLE: Record<Stage, string> = {
  drafting: 'Drafting', draft_reviewed: 'Reviewed', posted: 'Posted', in_progress: 'In progress',
  deployed: 'Deployed', pr_out: 'PR out', review_activity: 'Review', merged: 'Merged',
}
export function Board({ items, onOpen, onOpenTerminal }: {
  items: WorkItem[]; onOpen: (i: WorkItem) => void; onOpenTerminal: (t: TermTarget) => void
}) {
  const cols = COLUMNS.map(s => ({ s, list: items.filter(i => i.stage === s) })).filter(c => c.list.length)
  return (
    <div className="board">
      {cols.map(({ s, list }) => (
        <div key={s} className="column">
          <h3>{TITLE[s]} <span className="count">{list.length}</span></h3>
          {list.map(i => <Card key={i.id} item={i} onOpen={onOpen} onOpenTerminal={onOpenTerminal} />)}
        </div>
      ))}
    </div>
  )
}
