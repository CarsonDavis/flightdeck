# Flightdeck Roadmap

Where this is and where it's headed. Today's build is deliberately **MMGIS-only**;
the larger vision is a multi-project cockpit.

## Now — v1 (MMGIS-only, shipped)

A single glanceable board for the MMGIS repo: work items across the
drafting → posted → in-progress → deployed → PR → review → merged pipeline, a
"needs my attention" lane, an Active/All filter, click-to-expand detail (rendered
markdown), and an embedded terminal to launch/resume the Claude session for a
worktree.

Sessions are attributed to the worktree whose **files they actually touch**, not
the directory they were launched from — so launching everything from the main
checkout and aiming terminals at different worktrees still files each session
under the right worktree. Sessions dominated by a non-MMGIS repo are excluded
from the MMGIS board (rather than mis-filed under the main checkout).

## Next — the multi-project cockpit

The reason sessions get excluded today is that the board only understands one
repo. The real shape is a **cockpit with a page per project**:

- **A project switcher / home.** Top-level view listing every project you work in
  (MMGIS, flightdeck, fossil-map, …), each with at-a-glance counts (in progress,
  needs-me, deployed) — so you see the whole workshop, then drill in.
- **One board page per project.** Each project gets the v1 board, scoped to its
  own worktrees, deployments, issues, PRs, and sessions. A flightdeck session
  shows under flightdeck; a fossil-map session under fossil-map. Nothing is
  excluded — it just lives on the right page.
- **Config-driven project discovery.** Today `config.repos` is a single hardcoded
  MMGIS entry. Generalize to a list (or auto-discover `~/github/*` git repos),
  each with its own default branch, drafts dir, deploy command, and GitHub slug.
  The deployment collector (`list.sh`) becomes per-project rather than global.
- **Cross-project "needs my attention".** A unified inbox spanning all projects —
  the one view that answers "what should I touch next?" regardless of repo. This
  is arguably the highest-value multi-project feature.
- **Cross-project agent view.** `claude agents --json` already spans every repo;
  surface all running/resumable sessions in one place, each linking to its
  project page, so a session is never lost no matter where it was launched.

## Later — nice-to-haves

- **Live status push** instead of polling: Claude Code `http` hooks
  (`SessionStart`/`Stop`/`Notification`) POST to the backend for instant
  running/idle/blocked updates, plus a transcript-staleness watchdog to catch a
  *stuck* agent (a Stop-only design can't).
- **Issue ↔ PR linking** so a posted issue and its open PR collapse to one card
  (needs `Closes #N` in PR bodies or front-matter — no reliable signal today).
- **Timeline / history** per work item: when it entered each stage.
- **Stale-worktree cleanup hints**: a merged worktree still on disk is a
  tear-down candidate; surface it.
- **Per-project deploy actions** from the board (start/stop a deployment), not
  just observe.

## Non-goals

- Not an IDE: it links out to GitHub / opens terminals; it doesn't edit code or
  issues in-app.
- Not multi-user / hosted: a personal, local, loopback-only tool.
