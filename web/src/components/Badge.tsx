import type { Stage } from '../types'
const LABEL: Record<Stage, string> = {
  drafting: 'Drafting', draft_reviewed: 'Reviewed', posted: 'Posted',
  in_progress: 'In progress', deployed: 'Deployed', pr_out: 'PR out',
  review_activity: 'Review', merged: 'Merged',
}
export function Badge({ stage }: { stage: Stage }) {
  return <span className={`badge badge-${stage}`}>{LABEL[stage]}</span>
}
