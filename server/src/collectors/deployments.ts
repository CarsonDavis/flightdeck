import { run } from '../exec.js'
import { config } from '../config.js'
import type { DeploymentInfo } from '../types.js'

export function parseDeployments(table: string): DeploymentInfo[] {
  const lines = table.split('\n').map(l => l.trim()).filter(Boolean)
  const rows = lines.slice(1) // drop header
  // Every column value is space-free (dir basename, git branch, port, db name,
  // yes/no, up/down), so split on ANY whitespace run. This is robust to a long
  // branch/dir overflowing its fixed-width column (which leaves a single space
  // and would defeat a `\s{2,}` split, corrupting every later field).
  return rows
    .map(line => line.split(/\s+/))
    .filter(f => f.length === 6) // skip malformed rows rather than emit garbage
    .map(([dir, branch, portRaw, dbRaw, dbq, server]) => {
      const port = portRaw && portRaw !== '-' ? Number(portRaw) : null
      const db = dbRaw && dbRaw !== '-' ? dbRaw : null
      return {
        dir, branch,
        port: Number.isFinite(port as number) ? port : null,
        db,
        dbExists: dbq === 'yes',
        serverUp: server === 'up',
        url: port != null ? `http://localhost:${port + 1}` : null,
      }
    })
}

export async function fetchDeployments(): Promise<DeploymentInfo[]> {
  const r = await run('bash', [config.deploymentListScript])
  return r.ok ? parseDeployments(r.stdout) : []
}
