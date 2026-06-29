# Frontend rendering

A small React + Vite SPA in `web/src/`. It is a thin view over `/api/state`: it fetches the `Snapshot`, derives a couple of counts, and renders. All the real logic (stages, badges, attention, sessions) is computed server-side; the frontend never re-derives any of it.

## Build & dev setup

`web/vite.config.ts` serves the SPA on **4316** and proxies `/api` (HTTP **and** WebSocket, via `ws: true`) to **`http://localhost:4317`**. So the browser only ever talks to its own origin; the proxy bridges API and terminal traffic to the backend.

## App shell (`App.tsx`)

State held: the latest `Snapshot`, an error string, a `filter` (`'active' | 'all'`), the `selectedId` (for the modal), and a `TermTarget | null` (for the terminal).

**Polling.** An effect fetches `/api/state` immediately, then every **8s** (`setInterval(load, 8000)`), guarded by an `on` flag so a late response after unmount is dropped. This is independent of the backend's own 8s loop.

**Render gating.** If there's an error and no snapshot yet → "Cannot reach server". If no snapshot yet → "Loading…". All hooks run before these early returns (noted in a comment) so hook order stays stable.

**Derived counts and filtering:**

```ts
const all = snap.items
const doneCount = all.filter(i => i.stage === 'merged').length
const items = filter === 'active' ? all.filter(i => i.stage !== 'merged') : all
const needs = items.filter(i => i.attention.length > 0).length
```

- **Active** filter hides merged work; **All** shows everything. `doneCount` is shown separately in the header regardless.
- `needs` is the attention count, shown in the header.

**Selection resolution (stable ids).** The modal tracks a `selectedId`, not the item object, and re-resolves it against the **freshest** `all` each poll:

```ts
const selected = selectedId ? all.find(i => i.id === selectedId) : undefined
```

So an open modal updates live with new data, and **closes automatically if the item disappears** (e.g. its branch merged out of the Active view). This is why correlation works so hard to keep `WorkItem.id` stable across polls — an unstable id would make the modal flicker shut. Note `selected` resolves against `all`, not the filtered `items`, so a modal opened on an item stays open even after a filter change hides it from the board.

**Layout:** header (title, Active/All toggle, counts), then `AttentionLane`, then `Board`, then the optional `Modal` and `Terminal` overlays.

## The attention lane / board

The lane is a **highlight/summary**, not a separate bucket — both get the full item list:

```tsx
<AttentionLane items={items} … />
<Board items={items} … />
```

An item with attention flags therefore renders **twice on purpose** (by request): once in the "Needs my attention" lane and once in its normal stage column. No React key collision — the two cards are in separate subtrees, so `key={i.id}` is unique among each parent's children. (Earlier this filtered attention items out of the board; that was reversed deliberately.)

### AttentionLane (`AttentionLane.tsx`)

Filters to `attention.length > 0`; renders nothing if empty. Each row is a `Card` plus a `<ul>` of human-readable reasons mapped from the flags (`review_changes_requested → "Changes requested"`, `checks_failing → "CI failing"`, `pr_approved_ready → "Approved — ready to merge"`, `review_requested_from_me → "Review requested from you"`).

### Board (`Board.tsx`)

`COLUMNS` is the same `Stage` order as the server's `ORDER` (kept in sync manually). It buckets items by `stage`, **drops empty columns** (`.filter(c => c.list.length)`), and renders one column per non-empty stage with a `TITLE` map for headers. Each item renders as a `Card`.

## Card (`Card.tsx`)

The atomic unit, used by both the lane and the board. Shows:

- **Title** and a row of `Badge` pills (one per `item.badges`, server-ordered).
- **Links** (each `stopPropagation`s so clicking a link doesn't open the modal):
  - PR `#number` → the PR URL.
  - `▶ open` → the deployment URL, **only when `deployment.serverUp && deployment.url`** (a down deployment shows no live link).
  - Issue `#number` → the issue URL.
- **Session summary:** a green running-dot with the running count, and a `⟳N` resumable count, with a `"N running, M resumable"` tooltip. Shown only if there are sessions.
- **`＋ session` button** (only when the item has a worktree): calls `onOpenTerminal({ cwd: wt.dir, session: 'new', … })` to launch a fresh session in that worktree straight from the card.

The whole card is clickable (opens the modal) when an `onOpen` handler is passed.

## Badge (`Badge.tsx`)

A trivial pill: `<span class="badge badge-<stage>">{LABEL[stage]}</span>`. The CSS class encodes the color per stage.

## Modal (`Modal.tsx`)

Opened by clicking a card. Shows the full detail:

- **Header:** title + badges + a `×` close button. **Esc closes it** (a `window` keydown listener in a normal-phase effect).
- **Links:** PR (with its lowercased state, e.g. "merged"), issue, the live deployment link (again gated on `serverUp`), and the worktree's absolute dir as muted text.
- **Agent sessions** (shown if there's a worktree or any sessions):
  - A `+ New session` button (when there's a worktree) → launch a fresh session.
  - The session list shows **running first, then resumable**, capped at `RESUME_CAP = 12` resumable entries (with a "+ N older resumable session(s) (most recent shown)" note for the remainder — and since `collectSessions` sorts newest-first, the shown ones are the most recent).
  - Each row: a running dot or muted "resumable", the short session id (`slice(0,8)`), and the label. **Only resumable sessions get a `Resume ▸` button** (resuming a live one would spawn a second `claude` on the same transcript — commented inline); running ones show "live elsewhere".
  - If no sessions exist for a worktree, a "start one above" hint.
- **Body:** the item's markdown (`item.body`) rendered with `react-markdown` + `remark-gfm`, or "No description.".

## Terminal overlay

Documented fully in [`terminal.md`](terminal.md). Worth noting here is the **Esc layering**: the Modal's Esc listener is normal-phase; the Terminal's is **capture-phase with `stopPropagation`**. So when both are open, pressing Esc closes only the Terminal (the topmost overlay) and the keystroke never reaches the Modal underneath. Closing the Terminal then leaves the Modal open; a second Esc closes the Modal.

## Why the frontend mirrors the types

`web/src/types.ts` is a hand-maintained copy of `server/src/types.ts` (v1 keeps them in sync manually, per its header comment). The SPA imports only `WorkItem`/`Stage`/`AttentionFlag` etc.; the server-only `RawState`/`DraftInfo`/`Deps` are not mirrored. The `ORDER`/`COLUMNS` stage arrays are likewise duplicated — a drift risk flagged in [`limitations.md`](limitations.md).
