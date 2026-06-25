import type { Server } from 'node:http'
import os from 'node:os'
import { WebSocketServer } from 'ws'
import pty from 'node-pty'
import { getCache } from './state.js'

// Directories we will allow spawning a shell in: every known worktree plus every
// observed session cwd. Prevents a client from spawning `claude` in an arbitrary path.
function allowedDirs(): Set<string> {
  const dirs = new Set<string>()
  for (const i of getCache().items) {
    if (i.worktree) dirs.add(i.worktree.dir)
    for (const s of i.sessions) dirs.add(s.cwd)
  }
  return dirs
}

const CLAUDE_BIN = 'claude'

export function attachTerminal(server: Server): void {
  const wss = new WebSocketServer({ server, path: '/api/terminal' })

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url ?? '', 'http://localhost')
    const cwd = url.searchParams.get('cwd') ?? ''
    const session = url.searchParams.get('session') ?? 'new'

    if (!allowedDirs().has(cwd)) {
      ws.send('\r\n\x1b[31m[flightdeck] refused: not a known worktree/session directory\x1b[0m\r\n')
      ws.close()
      return
    }

    const args = session && session !== 'new' ? ['--resume', session] : []
    let term: pty.IPty
    try {
      term = pty.spawn(CLAUDE_BIN, args, {
        name: 'xterm-256color', cwd, cols: 80, rows: 24,
        // ensure ~/.local/bin (where claude usually lives) is on PATH for the child
        env: { ...process.env, PATH: `${os.homedir()}/.local/bin:${process.env.PATH ?? ''}` },
      })
    } catch (e: any) {
      ws.send(`\r\n\x1b[31m[flightdeck] failed to start claude: ${e?.message ?? e}\x1b[0m\r\n`)
      ws.close()
      return
    }

    term.onData(d => { try { ws.send(d) } catch { /* socket closing */ } })
    term.onExit(() => { try { ws.close() } catch { /* already closed */ } })

    ws.on('message', raw => {
      let msg: any
      try { msg = JSON.parse(raw.toString()) } catch { return }
      if (msg.t === 'i' && typeof msg.d === 'string') term.write(msg.d)
      else if (msg.t === 'r' && msg.cols > 0 && msg.rows > 0) {
        try { term.resize(msg.cols, msg.rows) } catch { /* ignore bad size */ }
      }
    })
    ws.on('close', () => { try { term.kill() } catch { /* already gone */ } })
  })
}
