export type Stage =
  | 'drafting' | 'draft_reviewed' | 'posted'
  | 'in_progress' | 'deployed' | 'pr_out' | 'review_activity' | 'merged'

export type AttentionFlag =
  | 'review_changes_requested'   // my PR has changes requested
  | 'review_requested_from_me'   // someone wants my review
  | 'checks_failing'             // my PR's CI is red
  | 'pr_approved_ready'          // my PR approved + not draft
  // NOTE: deployment-down is deliberately NOT an attention flag — deployments
  // rest in the "down" state and start on demand, so flagging them all is noise.
  // The card already conveys up/down via the ▶ open link.

export type ChecksState = 'passing' | 'failing' | 'pending' | 'none'

export interface PrInfo {
  number: number; url: string; title: string; isDraft: boolean
  reviewDecision: '' | 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED'
  checks: ChecksState; headRefName: string; mine: boolean
  reviewRequestedFromMe: boolean
  state: 'OPEN' | 'MERGED' | 'CLOSED'
  body?: string
  linkedIssues: number[]     // issues this PR closes (from "Closes #N" in the body)
}
export interface IssueInfo { number: number; url: string; title: string; body?: string }
export interface WorktreeInfo { dir: string; branch: string }
export interface DeploymentInfo {
  dir: string; branch: string; port: number | null; db: string | null
  dbExists: boolean; serverUp: boolean; url: string | null
}
export interface SessionRef {
  sessionId: string
  cwd: string                // launch dir (where `claude --resume` should run)
  ownerDir: string           // worktree dir this session actually works on (attributed by files touched)
  status: 'running' | 'resumable'
  label?: string; lastActive?: string
}
export interface DraftInfo {
  file: string; title: string
  stage: 'drafting' | 'draft_reviewed' | 'posted'
  issueNumber?: number
  body?: string
}

export interface WorkItem {
  id: string                 // stable key (issue#, else branch, else draft file)
  title: string
  stage: Stage               // furthest reached
  badges: Stage[]            // concurrent states
  attention: AttentionFlag[]
  isMine: boolean            // my work (worktree / my PR / my issue / draft) vs a review-only PR
  issue?: IssueInfo
  pr?: PrInfo
  worktree?: WorktreeInfo
  deployment?: DeploymentInfo
  sessions: SessionRef[]
  body?: string              // expandable detail text (issue body / draft / PR description)
}

export interface RawState {
  prs: PrInfo[]; issues: IssueInfo[]; worktrees: WorktreeInfo[]
  deployments: DeploymentInfo[]; sessions: SessionRef[]; drafts: DraftInfo[]
  mergedBranches: string[]   // branches merged into a repo's default branch (= done)
  allPrs: PrInfo[]           // PRs in any state, for linking merged/closed work by branch
  defaultBranches: string[]  // each repo's trunk (development/main) — not feature work
  branchIssues: Record<string, IssueInfo>  // branch name → issue it's linked to (gh issue develop)
}
