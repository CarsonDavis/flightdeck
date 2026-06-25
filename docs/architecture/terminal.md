# The embedded terminal

Flightdeck can launch or resume a Claude Code session in an embedded terminal. The backend half is `server/src/terminal.ts` (a WebSocket server bridging a `node-pty` process); the frontend half is `web/src/components/Terminal.tsx` (an xterm.js renderer). This is the only part of the system that *acts* rather than observes, so it's also the most security-sensitive.

## End-to-end shape

```
xterm.js (browser)  ⇄  WebSocket /api/terminal?cwd=…&session=…  ⇄  node-pty → claude
```

The browser opens a WebSocket through the Vite proxy (which forwards `/api` with `ws: true`) to the backend at 4317. The backend spawns a pseudo-terminal running `claude`, pipes its bytes to the socket, and writes the socket's input frames into the pty.

## Connection params

The client connects to `/api/terminal?cwd=<dir>&session=<uuid|new>`:

- `cwd` — the directory to spawn `claude` in. For a **launch** this is the worktree dir; for a **resume** it's the session's recorded `cwd` (its launch dir — the only place `claude --resume` finds the transcript).
- `session` — `'new'` to launch fresh, or a session UUID to resume.

## Backend validation (`attachTerminal`)

Two gates, both fail closed (send a red error line, then `ws.close()`):

### 1. Directory allowlist

```ts
function allowedDirs(): Set<string> {
  const dirs = new Set<string>()
  for (const i of getCache().items) {
    if (i.worktree) dirs.add(i.worktree.dir)
    for (const s of i.sessions) dirs.add(s.cwd)
  }
  return dirs
}
```

The requested `cwd` must be an **exact member** of the set of currently-known worktree dirs and observed session `cwd`s. This prevents a client from spawning `claude` in an arbitrary path. The set is recomputed from the live cache on every connection, so a worktree that has disappeared can no longer be targeted. (Exact-match only — no prefix/subdir allowance.)

### 2. Session UUID format

```ts
const isResume = session !== 'new'
if (isResume && !/^[0-9a-f-]{36}$/i.test(session)) { refuse }
```

`session` is interpolated into the `claude --resume <session>` argv. Restricting it to a 36-char UUID pattern stops it smuggling an extra flag/arg into `claude`. (`pty.spawn` takes an argv array, so there's no shell to inject through either — this is defense in depth.)

## Spawning the pty

```ts
const args = isResume ? ['--resume', session] : []
term = pty.spawn('claude', args, {
  name: 'xterm-256color', cwd, cols: 80, rows: 24,
  env: { ...process.env, PATH: `${os.homedir()}/.local/bin:${process.env.PATH ?? ''}` },
})
```

- A fresh launch runs bare `claude`; a resume runs `claude --resume <uuid>`.
- `~/.local/bin` is prepended to `PATH` because that's where `claude` typically lives and the server's own `PATH` may not include it.
- A spawn failure is caught, reported to the client, and the socket closed.

> **node-pty spawn-helper gotcha.** node-pty ships a prebuilt `spawn-helper` binary that must be executable, or `pty.spawn` fails at runtime. The root `package.json` has a `postinstall` that `chmod 0o755`s `node_modules/node-pty/prebuilds/{darwin-arm64,darwin-x64}/spawn-helper`. If you ever install with `--ignore-scripts` (or on a platform not in that list), the terminal will fail to spawn until the helper is made executable.

## Data plane and backpressure

```ts
term.onData(d => {
  try { ws.send(d) } catch { /* socket closing */ }
  if ((ws.bufferedAmount ?? 0) > 1_000_000) {
    term.pause()
    const resume = () => { if ((ws.bufferedAmount ?? 0) < 100_000) term.resume(); else setTimeout(resume, 50) }
    resume()
  }
})
```

pty output is forwarded straight to the socket. If the socket's buffered bytes exceed **1 MB** (a flooding child like `yes` outrunning the client), the pty is **paused** and a 50 ms poller resumes it once the buffer drains below **100 KB**. Crude but effective hysteresis that prevents unbounded memory growth.

## Input protocol (client → server)

The client sends JSON frames; the server parses and dispatches by a `t` (type) tag. Anything that doesn't parse, or has an unknown shape, is silently ignored.

| Frame | Meaning | Validation |
|-------|---------|-----------|
| `{ t: 'i', d: string }` | **Input** — keystrokes; written to the pty. | `d` must be a string |
| `{ t: 'r', cols, rows }` | **Resize** — resize the pty. | both integers, `> 0`, `<= 1000`; a bad resize is caught and ignored |

(The server→client direction is raw terminal bytes, not framed — xterm.js writes them directly.)

## Teardown

```ts
let done = false
const cleanup = () => {
  if (done) return
  done = true
  try { term.kill() } catch {}
  try { ws.close() } catch {}
}
term.onExit(cleanup)
ws.on('close', cleanup)
ws.on('error', cleanup)
```

A single **idempotent** `cleanup` is wired to every end path: pty exit, socket close, socket error. The `done` guard makes repeated calls no-ops. The `ws.on('error', …)` listener is essential — without it, a socket error would be an unhandled `'error'` event, an uncaught exception, and the whole server would go down (documented inline).

## Frontend (`Terminal.tsx`)

An overlay component rendered when `App` has a `TermTarget = { cwd, session, label }`. On mount it:

1. Creates an `XTerm` with a `FitAddon`, opens it into a host div.
2. Opens `new WebSocket("ws(s)://<host>/api/terminal?cwd=…&session=…")` (protocol picked from `location.protocol`).
3. On open: `fit()` to the container and send a `{ t: 'r', cols, rows }` resize, then `focus()`.
4. `onmessage` writes server bytes to the terminal; keystrokes (`term.onData`) are sent as `{ t: 'i', d }`.
5. `window` resize re-fits and re-sends a resize frame.
6. On close/error it writes a grey/red status line into the terminal so the user sees the session ended rather than a frozen screen.

Cleanup (effect teardown) removes the resize listener, disposes the data subscription, closes the socket, and disposes the terminal. The effect re-runs (full teardown + respawn) whenever `target.cwd` or `target.session` changes.

**Esc handling.** The terminal registers its Escape listener in the **capture phase** with `stopPropagation`, so pressing Esc closes the terminal (the top overlay) without also triggering the Modal's Esc handler underneath it. See [`frontend.md`](frontend.md) for the full overlay layering.
