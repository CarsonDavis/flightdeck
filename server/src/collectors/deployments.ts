import { run } from '../exec.js'
import { config } from '../config.js'
import type { DeploymentInfo } from '../types.js'

export function parseDeployments(table: string): DeploymentInfo[] {
  const lines = table.split('\n').map(l => l.trimEnd()).filter(Boolean)
  const rows = lines.slice(1) // drop header
  return rows.map(line => {
    const [dir, branch, portRaw, dbRaw, dbq, server] = line.split(/\s{2,}/)
    const port = portRaw && portRaw !== '-' ? Number(portRaw) : null
    const db = dbRaw && dbRaw !== '-' ? dbRaw : null
    return {
      dir, branch,
      port, db,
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
