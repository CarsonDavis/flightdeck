import os from 'node:os'
import path from 'node:path'

export interface RepoConfig {
  name: string
  dir: string
  defaultBranch: string   // a branch merged into this is "done"
  draftsDir?: string      // absolute dir of issue .md drafts
  githubRepo?: string     // owner/name, for URL building
}

const HOME = os.homedir()

export const config = {
  githubLogin: '@me',     // gh resolves @me; used for assignee/review filters
  repos: [
    {
      name: 'MMGIS',
      dir: path.join(HOME, 'github/MMGIS'),
      defaultBranch: 'development',
      draftsDir: path.join(HOME, 'github/MMGIS/docs/superpowers/issues'),
      githubRepo: 'NASA-IMPACT/MMGIS',
    },
  ] as RepoConfig[],
  claudeProjectsDir: path.join(HOME, '.claude/projects'),
  deploymentListScript: path.join(
    HOME, 'github/MMGIS/.claude/skills/mmgis-deployment/scripts/list.sh'),
  pollIntervalMs: 8000,
}
