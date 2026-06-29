# Flightdeck — agent instructions

Flightdeck is a personal, local, loopback-only dashboard for tracking parallel
development work (MMGIS today). Node+TypeScript backend in `server/`, Vite/React
SPA in `web/`, npm workspaces. Start both with `npm run dev` (API on :4317,
board on :4316).

## Documentation is part of every change (REQUIRED)

The architecture docs are the source of truth we reason about, critique, and
hunt bugs in. They must never drift from the code. **Every change you make must
update the documentation at the appropriate level of detail, in the same commit
as the code.** A change is not complete until its docs are updated.

Match the level of detail to the change:

| Change | Update at minimum |
|--------|-------------------|
| New/changed parsing, correlation, derivation, or attribution logic | the relevant `docs/architecture/*.md` chapter — what it does, how it's calculated, edge cases |
| New field/type, or changed meaning of one | `docs/architecture/data-model.md` |
| New collector / data source | `docs/architecture/collectors.md` + the data-flow diagram in `docs/architecture/README.md` |
| New API route, WebSocket message, or terminal behavior | `docs/architecture/state-and-api.md` or `docs/architecture/terminal.md` |
| New/changed UI surface (card, lane, modal, filter, terminal) | `docs/architecture/frontend.md` |
| A known sharp edge, latent bug, or deliberate limitation | `docs/architecture/limitations.md` |
| A shipped feature or a scope decision | `README.md` / `ROADMAP.md` as appropriate |

Rules:
- **Document what the code actually does**, not what it should do. If code and a
  doc/comment disagree, fix the doc and note the discrepancy in `limitations.md`.
- Keep docs concise and skimmable: headings, short paragraphs, tables, small
  snippets. Cite real `file.ts:function` so a reader can jump to the code.
- Never hard-wrap markdown mid-paragraph.
- If a change makes a doc section wrong, fix that section — don't append a
  contradiction.
- If you genuinely changed nothing about behavior/structure (e.g. a typo fix),
  say so explicitly rather than skipping the check silently.

`docs/architecture/` is the canonical map; `docs/design.md`, `docs/*-spike.md`,
and `docs/research-*.md` are historical/decision records — don't retrofit them.

## Engineering conventions

- TypeScript strict; ESM. Parsers are **pure** (`string -> typed[]`); the live
  command runner (`exec.ts`) is a separate thin layer so parsing is testable
  without the tools installed.
- **Tests are not optional.** Backend logic changes need Vitest coverage
  (`server/test/*.test.ts`), ideally against captured real-output fixtures. Run
  `npm test` (both workspaces) before claiming done; report actual results.
- **Never claim the frontend works from `tsc`/API checks alone.** `tsc` passes
  clean on runtime React bugs (e.g. Rules-of-Hooks crashes) and says nothing
  about whether the page renders or the dev server is even up. Before reporting
  any UI change as working, run `npm run smoke` — it loads the board in a real
  headless browser and fails on any console error, page error, failed request,
  or empty render. Report its actual output. If it can't connect, the board is
  down — restart it (see below) and re-run; don't report success.
- **Keeping the board up:** Vite dies on its own (exit 143) while the API
  survives, leaving "server up, board down". Run the supervisor — it health-checks
  each service and restarts whichever is down: `nohup npm run dev:keep
  >/tmp/flightdeck-supervise.log 2>&1 </dev/null & disown`. Then `npm run smoke` to
  confirm the board actually renders. (macOS has no `setsid`; use `nohup … &
  disown`.)
- Attribute work by **what it observably is** (files touched, real PR/server
  state), never by assumption (launch dir, mere existence). This principle has
  caught most of our bugs — uphold it.
- The core board must never depend on agent self-report; it observes reality.
- Don't run `npm run dev` from an automated/subagent context — it never exits.
  Verify with `npx vitest run`, `npx tsc --noEmit`, and short curl probes.

## Safety

- The server binds to `127.0.0.1` only — the `/api/terminal` WebSocket spawns an
  interactive `claude` (command execution as the user). Never bind to `0.0.0.0`.
- node-pty's prebuilt `spawn-helper` ships non-executable; a root `postinstall`
  chmods it. Keep that, or `posix_spawnp failed` returns.
