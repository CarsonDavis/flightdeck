# Running Flightdeck

## Prerequisites
- `gh` authenticated (`gh auth status`)
- `claude` on PATH (`claude agents --json` works)
- MMGIS checked out at `~/github/MMGIS` (provides `list.sh` + issue drafts)

## Run
```bash
npm install
npm run dev
```
- API: http://localhost:4317/api/state
- Board: http://localhost:4316

## Notes
- Deployment ▶ open links appear only when that deployment's server is **up**
  (start one with the MMGIS deployment skill).
- Agent dots reflect `claude agents --json` (running sessions); resumable
  sessions are read from `~/.claude/projects/`.
- The backend re-polls every 8s (`config.pollIntervalMs`); the SPA re-fetches
  `/api/state` every 8s.

## Quick API smoke (no browser)
```bash
# start the API alone, briefly:
PORT=4317 npx tsx server/src/server.ts &   # in the repo root
sleep 10
curl -s localhost:4317/api/state | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{const s=JSON.parse(d);console.log("items:",s.items.length,"withPR:",s.items.filter(i=>i.pr).length)})'
kill %1
```
