#!/usr/bin/env bash
# supervise.sh — keep the Flightdeck dev servers up.
#
# The web (Vite) process occasionally dies on its own (exit 143) while the API
# survives, leaving "server up, board down". This loop health-checks each service
# independently and restarts only the one that's down. Run it detached and leave
# it; it self-heals.
#
#   nohup ./scripts/supervise.sh >/tmp/flightdeck-supervise.log 2>&1 </dev/null & disown
#   (or: npm run dev:keep)
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOG=/tmp/flightdeck-dev.log
API=http://localhost:4317/api/health
WEB=http://localhost:4316

up() { curl -s -o /dev/null --max-time 3 "$1"; }
ts() { date '+%H:%M:%S'; }

start_server() {
  pkill -f "tsx watch src/server.ts" 2>/dev/null
  ( cd "$ROOT" && nohup npm run dev -w server >>"$LOG" 2>&1 </dev/null & )
}
start_web() {
  pkill -f "vite --port 4316" 2>/dev/null
  ( cd "$ROOT" && nohup npm run dev -w web >>"$LOG" 2>&1 </dev/null & )
}

echo "[$(ts)] supervisor started (pid $$)"
while true; do
  if ! up "$API"; then echo "[$(ts)] API down → restarting server"; start_server; sleep 6; fi
  if ! up "$WEB"; then echo "[$(ts)] web down → restarting vite";   start_web;   sleep 6; fi
  sleep 8
done
