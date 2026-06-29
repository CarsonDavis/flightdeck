// Frontend mirror of server/src/types.ts (kept in sync manually for v1).
export type Stage =
  | 'drafting' | 'draft_reviewed' | 'posted'
  | 'in_progress' | 'deployed' | 'pr_out' | 'review_activity' | 'merged'

export type AttentionFlag =
  | 'review_changes_requested'
  | 'review_requested_from_me'
  | 'checks_failing'
  | 'pr_approved_ready'

export type ChecksState = 'passing' | 'failing' | 'pending' | 'none'

export interface PrInfo {
  number: number; url: string; title: string; isDraft: boolean
  reviewDecision: '' | 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED'
  checks: ChecksState; headRefName: string; mine: boolean
  reviewRequestedFromMe: boolean
  state: 'OPEN' | 'MERGED' | 'CLOSED'
  body?: string
  linkedIssues: number[]
}
export interface IssueInfo { number: number; url: string; title: string; body?: string }
export interface WorktreeInfo { dir: string; branch: string }
export interface DeploymentInfo {
  dir: string; branch: string; port: number | null; db: string | null
  dbExists: boolean; serverUp: boolean; url: string | null
}
export interface SessionRef {
  sessionId: string
  cwd: string                // launch dir (where `claude --resume` runs)
  ownerDir: string           // worktree this session is attributed to
  status: 'running' | 'resumable'
  label?: string; lastActive?: string
}
export interface WorkItem {
  id: string
  title: string
  stage: Stage
  badges: Stage[]
  attention: AttentionFlag[]
  isMine: boolean
  issue?: IssueInfo
  pr?: PrInfo
  worktree?: WorktreeInfo
  deployment?: DeploymentInfo
  sessions: SessionRef[]
  body?: string
}
