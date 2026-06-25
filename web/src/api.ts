import type { WorkItem } from './types'
export interface Snapshot { items: WorkItem[]; generatedAt: string }
export async function fetchState(): Promise<Snapshot> {
  const r = await fetch('/api/state')
  if (!r.ok) throw new Error(`state ${r.status}`)
  return r.json()
}
