# dsh-session-timeline

[![npm](https://img.shields.io/npm/v/@columforge/session-timeline)](https://www.npmjs.com/package/@columforge/session-timeline)
[![CI](https://github.com/columforge/dsh-session-timeline/actions/workflows/ci.yml/badge.svg)](https://github.com/columforge/dsh-session-timeline/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-BSD--3--Clause-blue)](LICENSE)
[![DSH](https://img.shields.io/badge/DSH-%3E%3D%200.1.3--alpha.1%20%3C%202.0.0-informational)](README.en.md#dsh-version-support)

English | [中文](README.md)

**A DSH (DeepSeek Harness) plugin that draws every session of a workspace onto one fishbone timeline.**
Handoff lineage, fork branches and manual links in one picture; double-click any node to jump straight to that session. Read-only over session logs — install and go.

![Session timeline overview](docs/images/en/timeline-overview.png)

Once a workspace accumulates sessions, the sidebar list cannot answer questions like: which session did this one hand off from, which one was it forked from, and which session called handoff but never got a successor? session-timeline reads the DSH session logs directly, lays the workspace's top-level sessions out on a fishbone ordered by time, and draws the lineage edges.

[Highlights](#highlights) · [Features](#features) · [Installation](#installation) · [Usage](#usage) · [How it works](#how-it-works) · [Performance](#performance) · [Configuration](#configuration) · [Version support](#dsh-version-support) · [Data and privacy](#data-and-privacy) · [API](#api) · [Development](#development)

## Highlights

**Lineage at a glance.** Handoff chains, fork branches and manual links are drawn as edges — orthogonal, obstacle-avoiding routes that never cross a session box. A fork's source is inferred from its inherited-prefix signature; no match means no edge, nothing is invented.

![Lineage edges: dashed orange for manual links, solid purple for fork branches](docs/images/en/timeline-lineage.png)

*Dashed orange = manual link, solid purple = fork branch; "handoff" and "fork" are session tags.*

**All workspaces, one time scale.** One fishbone per workspace, stacked vertically. The same column sits at the same x in every lane, so timelines can be compared across workspaces; lanes collapse and filter.

![Lane filter: check which workspaces stay on the canvas](docs/images/en/timeline-lane-filter.png)

*"Lane filter": check which of all workspaces stay on the canvas — one fishbone each, on one shared time scale.*

**Click a node, read the whole session.** The detail pane lists the lineage, the handoff calls and a strip of turn bars. Click any turn to read it in full, hit "Locate" to scroll the conversation to that turn, or "Switch to this session" to open it.

![Detail pane and turn strip](docs/images/en/timeline-detail.png)

*Detail pane of a selected node: lineage row, turn strip, "Locate" and "Switch to this session".*

**Opens without waiting.** A persistent index, decoding of appended zstd frames only, and index builds on worker threads. The first open after a host restart returns a skeleton right away (measured on one machine: 36 ms for the largest workspace, 0.37 s for all workspaces) and no longer blocks the DSH host.

**Read-only, nothing uploaded.** It reads session logs and the workspace registry only — never modifies session storage, never uploads data.

## Features

| Capability | Description |
|---|---|
| Fishbone timeline | Central horizontal spine with date ticks; session nodes alternate above and below it, each on a rib |
| Lineage visualization | Solid blue = handoff chain (single child, child not a fork); solid purple = branch (parent shows a `⑂N` fan-out badge, or the child is a fork — a fork is always a branch, whatever the fan-out); dashed orange = manual link |
| Manual links | Drag between nodes to record "this session continued from that one"; semantics are merged with native lineage |
| Handoff hints | Purple frame = called the handoff skill and has no predecessor (predecessor pending); gold frame = a handoff call occurred and there is no successor (successor pending) |
| Archived sessions | Header switch between **Show all sessions** (default; archived boxes dashed and tagged) and **Hide archived sessions**; archive state comes from the workspace registry's archive set |
| Detail pane + turn strip | Click a node for its details; a strip of turn bars pages through the whole conversation (assistant replies use the same Markdown renderer as the conversation view); turns that called handoff are highlighted in gold |
| Workspace switch | Header dropdown switches the session bucket; the current session's workspace shows by name; **All workspaces** draws every workspace onto one canvas (one timeline per workspace on a shared scale, nodes tagged with their workspace); the tab title shows the live top-level session count |
| One-click jump | Double-click a node (or the detail-pane button) to switch to that session, across workspaces |
| Locate in conversation | "Locate" in the detail pane switches the conversation to that session and scrolls to the selected turn — works for any session (the current session uses the turn/start seq of the turnOutline projection; other sessions use the user-message seq from `/turns` through the official `loadThrough`) |
| UI language | Follows the language configured in DSH (中文 / English / 日本語 / Español / Français / Deutsch / Русский / Português), switching live |

## Installation

Prerequisite: DSH (DeepSeek Harness ≥ v0.1.3-alpha.1) installed and running; see [DSH version support](#dsh-version-support).

```bash
dsh plugin --profile web add @columforge/session-timeline
```

Or enter the package name `@columforge/session-timeline` under "Add plugin" on the DSH Plugins page. Once installed, the right sidebar gains a **Session Timeline** tab.

<details>
<summary>Other ways to install</summary>

**Market index** — add this index URL under DSH **Plugins → Discover**; the newest entry is the version published to npm:

```
https://columforge.github.io/dsh-session-timeline/market-index.json
```

**git source (backup channel)** — command-line install; `<commit>` is the commit the version tag points to (e.g. `v0.1.4`):

```bash
dsh plugin --profile web add "git+https://github.com/columforge/dsh-session-timeline.git#<commit>"
```

**Release tarball** — download the `.tgz` from [GitHub Releases](https://github.com/columforge/dsh-session-timeline/releases), extract it, and enter the **local path of the extracted directory** under "Add plugin".

**Build from source** (developers):

```bash
git clone https://github.com/columforge/dsh-session-timeline.git
cd dsh-session-timeline
npm run build        # needs DSH_CHECKOUT pointing at a DSH source checkout (see "Development")
```

Then enter this directory as the local path under "Add plugin".

</details>

## Usage

### Quick reference

| Action | Effect |
|---|---|
| **Double-click** a node | Switch to that session (across workspaces) |
| **Drag** a node onto another | Create a manual link |
| **Click** a node | Open the detail pane: lineage, handoff calls, turn strip |
| Left-drag on empty canvas | Pan |
| `− N% +`, top-left | Zoom (±10% steps, 10%–300%, anchored at the viewport center; click N% to reset to 100%) |
| Click a lane name (`▸`/`▾` prefix) | Collapse / expand that workspace |

### Time semantics

- **Timeline position / axis ticks / node time = last activity time** (`lastAt`)
- **Creation time = time of the first real user message** (shown in the detail pane only); when the two differ, the pane marks "log created" to flag shell sessions opened long before real use

### Canvas and views

**Wheel**: native browser scrolling (vertical/horizontal); the panel does not intercept it. Ctrl+wheel = browser zoom.

#### All workspaces on one canvas

- The workspace dropdown gains "**All workspaces**": one fishbone lane per workspace, stacked vertically; all lanes share ONE horizontal scale — the same column maps to the same x in every lane, and vertical date gridlines align across lanes for cross-workspace comparison
- Lane order follows the current sort and direction (by default the lane with the newest session sits on top); each lane is labeled with its workspace name + session count, and node cards still carry the workspace tag
- Lineage (native handoff/branch, manual links) never crosses workspaces; edges route within their own lane; in the all-workspaces view a manual drag only links two sessions of the same workspace — cross-workspace pairs are rejected with a localized error (`crossWorkspace`)
- **Lane collapse**: click a lane name to collapse/expand it; a collapsed lane is a slim label-only band and its sessions stay out of the shared scale
- **Lane filter**: the header "Lane filter" picker checks which workspaces to show (All / None / Only current workspace); hidden lanes drop off the canvas and the tab-title count entirely
- The tab-title count follows the current view (single workspace / all)

#### Ordering and direction

- Sort key dropdown: **by creation time (default) / by last activity**
- Direction: **newest-first (default) / oldest-first**; newest-first puts the spine arrow on the left end

#### Archived sessions

- Header dropdown: **show all sessions (default) / hide archived sessions**; archive state comes from the workspace registry's archive set (what the DSH sidebar "archive" action writes)
- Show-all mode draws archived session boxes with **dashed borders** (see the color key below the canvas); hide mode removes them from the timeline (edges touching them drop out too)
- The tab-title count follows the selected mode

### Lineage rules

- **Nodes** = top-level sessions of the workspace (`session-` prefix; subagent sessions are not drawn)
- **Independent sessions** sit on the fishbone layer; **handoff-chain children** stack outward in lineage-depth rows, and branch children fan out beside their parent
- Edges use **orthogonal obstacle-avoiding routing** (A* with a congestion cost that spreads parallel wires) — never diagonal, never through a session box
- **Lineage = native edges ∪ manual edges**: in/out degree, `⑂N` badges, branch detection and the detail-pane arrow rows are all computed over the merged chain — once a parent with a native single child gains a manual successor, the single-child edge also renders as a purple branch
- **Edge class follows the child's physical lineage (since 0.1.1)**: an edge to a fork child (own `inherited:true` end-seed marker) is always a **branch** — solid purple, even when the parent has only that one successor; the blue handoff edge is reserved for a non-fork chain child (header `parentSession` lineage). DSH fork children also carry `isSeeded:true` in the header (the fork seed and the handoff seed share that bit), so the fork marker — not `isSeeded` — decides what is drawn
- **Native fork lineage inference**: since DSH v0.2.2-alpha.2 ordinary forks no longer write `parentSession` (upstream "ordinary forks independent of source lineage" decision, commit b096659245; `v0.2.1-rc.5` and earlier still wrote it), so the timeline recovers lineage from the fork's durable physical trace — the child's last `session/end-seed` event (`inherited:true`) marks the inherited prefix length, which is prefix-signature-matched (`(type,seq,time)` tuples) against the workspace's other top-level sessions; on multiple hits the earliest log `createdAt` wins. Inferred edges are marked "lineage inferred" in the detail pane's lineage row; no match (source deleted / cross-workspace) means no edge and no invention, marked "source missing". A fork child's creation time uses only its own first user message (inherited prefix skipped); handoff criteria likewise count own invocations only
- The **"handoff" tag** means the session **actually invoked the handoff skill** or started from a handoff seed (`isSeeded` without a fork marker; no text matching); the **"fork" tag** means the session is a fork child (own inherited marker present). The two are mutually exclusive: a fork child never gets the handoff tag even when `isSeeded:true`, and its detail pane shows no "seeded" wording
- Manual entries carry an inline "unlink" button; changes apply immediately

### Detail pane

- Selected node shows: title, creation → last-activity time (one row of monospaced digits), the lineage arrow row (`←` predecessor / `→` successor, orange = manual link, `⑂` = branch; omitted for a root session), and the list of handoff calls (`handoff × N` plus the turn/time/message seq of each call)
- **Turn strip**: one bar per turn (first/last turns larger; turns that called handoff in gold); click to read the full turn (user message as plain text + assistant reply rendered with the same Markdown renderer as the conversation view, each with a colored side bar instead of a role label, each truncated to 4000 chars); wheel on the detail frame = previous/next turn; the only aside is "Turn N / M"
- **Locate**: the "Locate" button right of the turn strip switches the conversation to the node's session and scrolls to the selected turn (first/last turn seq comes from `/turns`; the current session prefers the turnOutline turn/start seq; when a service or DOM hook is missing the button is disabled and degrades silently)
- Empty state (nothing selected) keeps two rows only: the two non-obvious interaction hints (drag to link / double-click to open) and the bare color key (edges and frame colors); the remaining interactions are surfaced by the canvas itself (hover tooltips, cursors, controls)
- The "Switch to this session" button jumps in one click

## How it works

```
~/.dsh/sessions/<bucket>/<sid>/session.v4.jsonl.zstd
  |  Read-only. Parsed once per log on a worker thread the first time it is seen; top-level sessions only
  v
~/.dsh/session-timeline/index/<bucket>.json       session records (derived cache; deleted = rebuilt)
~/.dsh/session-timeline/index/<bucket>.sig.json   fork lineage signatures
  |  every request only stats, comparing (size, mtimeMs) with the index
  |- unchanged  use the record as is
  |- grew       decode only the appended zstd frames and merge them into the record
  `- rebuild    hand to a worker thread; return the skeleton first, with partial: true
  v
GET /session-timeline/api/list  ->  "Session Timeline" tab in the right sidebar
```

Session logs are append-only zstd frames (DSH writes one frame per flush), so an incremental update only has to decode the new frames. The skeleton = the session list assembled from a log's first and last frames (placeholder titles), filled in automatically once the background build finishes. The index is only a cache: deleting it, corrupting it, or bumping `INDEX_VERSION` rebuilds it in the background. Manual links (edges recorded by dragging) are stored separately in `~/.dsh/session-timeline/<bucket>.json` and are independent of the index.

## Performance

| Scenario | ≤ 0.1.1 | 0.1.2 |
|---|---|---|
| First open after a host restart (largest workspace) | 5.8 s, blocking the DSH host's event loop meanwhile | skeleton in 36 ms, filled in after about 0.7 s |
| First open after a host restart (all workspaces) | about 15 s — beyond the panel's 15 s request timeout | skeleton in 0.37 s, filled in after about 1.9 s |
| Every later open | same as above (cache is in-memory only and cleared by a restart) | first response median 1.9 ms, max 27.6 ms |
| A session that keeps growing | the whole file is decompressed again on every poll | only the appended zstd frames are decoded |

Measured on one machine (2026-11-25): 23 workspaces, 2,005 session logs, 662 MB compressed; the index totals about 6 MB.

## Configuration

| Option | Default | Description |
|---|---|---|
| `storage_dir` | empty (i.e. `~/.dsh/session-timeline`) | Directory for manual links and the index |
| `workers` | `-1` | Background build threads: `-1` = `min(4, CPUs − 1)`, `0` = off (synchronous build inside the request, the previous behavior), `N` = that many; falls back to the synchronous build when a thread cannot start |

## DSH version support

Installation constraints: `package.json` declares `engines.dsh = ">=0.1.3-alpha.1 <2.0.0"` (the DSH plugin manager rejects a mismatched runtime at install/activation; the lower bound is the oldest DSH that can read v4 session logs) plus the peerDependencies (`@deepseek-ai/dsh-host-webserver` / `@deepseek-ai/dsh-client-ui-slots` `>=0.0.1-rc <2`, `cordis` `>=4.0.0-rc <5`). The correspondence between DSH versions and **session-timeline versions** is the table below:

| DSH version | session-timeline version | Fork lineage detection |
|---|---|---|
| `≥ v0.2.3-alpha.2` | **`≥ 0.1.1`** | inference only (as above); `≥ 0.1.1` is additionally required for fork edges to render correctly as **branches** (solid purple) — ≤ 0.1.0 mis-renders a single-successor fork edge as a handoff (solid blue) and labels fork children as handoffs. The storage format is verified unchanged (still `session.v4.jsonl.zstd`; SQLite persistence exists as a parallel alternative and is not part of this profile) |
| `≥ v0.2.2-alpha.2` (incl. current master) | **`≥ 0.0.32`** | inference only — upstream b096659245 stopped writing `parentSession` for ordinary forks ("ordinary forks independent of source lineage"; upstream upgrade guide at `docs/upgrade-guide/v0.2.1-rc.3/independent-session-forks`, that directory name predates the first shipping tag and is not a version marker). **Plugin ≤ 0.0.31 shows no fork lineage in this range** (that combination is exactly the "native branch not recognized" regression — upgrading the plugin restores it, no data migration needed) |
| `v0.1.7-alpha.1` ≤ X `< v0.2.2-alpha.2` | `≥ 0.0.18` | both paths in parallel: header `parentSession` + inherited-prefix inference (inference available from plugin 0.0.32; earlier plugins with the header path alone already cover forks in this range), backing each other up |
| `v0.1.3-alpha.1` ≤ X `< v0.1.7-alpha.1` | `≥ 0.0.18` | header `parentSession` path only (parent pointers written since DSH `v0.1.2-alpha.1`); the fork seed's `inherited:true` marker does not exist yet, so 0.0.32+ inference never triggers here and behavior equals the header path |
| `< v0.1.3-alpha.1` | — (no plugin version usable) | ❌ unsupported: pre-v4 formats, no `session.v4.jsonl.zstd`; those sessions cannot be read and do not appear |

- **Plugin version scheme**: `0.0.18` = first timeline release (native lineage via header + handoff criteria); `0.0.18 ~ 0.0.31` share the same lineage behavior (UI/geometry iterations in between; public release records 0.0.27 ~ 0.0.31); `0.0.32` = fork inherited-prefix inference release; `0.1.0` = turnOutline integration release (live turn strip in the detail pane, "Locate" jumps into any session, Markdown rendering of assistant replies; distribution channels went live with 0.1.0); `0.1.1` = fork-edge display fix (fork edges render as branches regardless of fan-out; fork/handoff labels are mutually exclusive) + v0.2.3-alpha.2 adaptation verification; `0.1.2` = loading-strategy release (persistent index + incremental merge of appended frames + skeleton-first responses, full builds on a worker thread — after a host restart session logs are no longer fully parsed synchronously); `0.1.3` = theme-adaptation release (panel colors now come from the current DSH theme tokens — the zoom pill and the lane-filter popup are readable again in the light theme, and cards, selects, the turn strip and the detail pane take their colors from the light/dark theme); `0.1.4` = maintenance release (no behavior change: React 19 client type-check coverage + re-verification against DSH 0.2.3-alpha.4).
- **Upgrade rule**: when DSH moves to `≥ v0.2.3-alpha.2`, upgrade the plugin to `≥ 0.1.1`; within `≥ v0.2.2-alpha.2` the plugin must be `≥ 0.0.32` (source builds/hot reload take effect immediately); across the other ranges the plugin is backward compatible and never needs downgrading.
- Inference is read-only over session logs: inherited-prefix `(type,seq,time)` signature matching + earliest log `createdAt` tie-break; no match means no edge, never an invented one.
- All other per-session features of top-level sessions (creation time and the like) behave identically across the v4-readable range — no version forks.
- Development/verification baseline: `0.1.2` was verified on DSH tag `dsh-v0.2.3-alpha.2` (`4b399c39a6`, 2026-11-22) — 131 tests plus the CRAP/duplication gates and the real-log differential guard (1994 sessions) passed, a live reconciliation against a production workspace passed (fork edges render as branches), and after the loading-strategy rework the 27 routes are byte-equal between the old and new implementations; `0.1.3` was re-verified on master after DSH `dsh-v0.2.3-alpha.3` (`841f76d3c5`, 2026-11-28; `1f385dfe66`) — tests, the CRAP/duplication gates and the real-log differential guard (including a route-level byte-for-byte comparison against the pre-rework loader) pass; `0.1.4` was re-verified on DSH `0.2.3-alpha.4` (`8856a879a4`, 2026-12-10) — 131 tests, the CRAP/duplication gates, the React 19 client type check (strict, zero errors), end-to-end API checks (401 unauthenticated / 200 with credentials / 404 unknown route) and a Web UI smoke test (real session nodes render, console free of React errors/warnings) all pass, with no behavior change.

## Data and privacy

- **Read-only** scan of `~/.dsh/sessions/<bucket>/<sessionId>/session.v4.jsonl.zstd` (header, title, first-user-message time, last-event time, handoff invocation details, per-event `(type,seq,time)` signatures for fork lineage inference): a file without an index record is built once from the whole log on a worker thread; afterwards every request only `stat`s the files, and a file that grew has just its appended zstd frames decoded and merged into the stored record. Child sessions (not `session-*`) do not take part in `/list`
- **Derived index**: `~/.dsh/session-timeline/index/<bucket>.json` (session records) and `<bucket>.sig.json` (signatures) — a pure cache, rebuilt automatically when deleted
- Archive state is **read-only** too: the workspace registry's archive set (service mirror, falling back to `~/.dsh/storages/workspace.json` `global.archivedSessionIds`)
- Manual links go to `~/.dsh/session-timeline/<bucket>.json` (isolated per workspace); the derived index is described above
- Nothing is uploaded; session storage is never modified

## API

Route prefix `/session-timeline/api`:

| Endpoint | Description |
|---|---|
| `GET /workspaces` | Workspace list `{ ok, workspaces: [{bucket, cwd, sessions, newest}] }` |
| `GET /list?workspace=<bucket\|__global__>&session=<id>` | Nodes (+ `archived` flag) + native edges + manual links; while the index is still being built it answers with skeletons (empty titles) plus `partial: true, build: { done, total }` — fields the settled response no longer carries |
| `GET /turns?session=<id>&workspace=<bucket>&turn=N` | Turn details (`&turn=N` fetches a single turn) |
| `POST /link` `{workspace?, session?, from, to}` | Create a manual link (direction normalized by creation time, idempotent); with `workspace=__global__` each endpoint resolves back to its own bucket — cross-workspace pairs fail with `crossWorkspace` |
| `POST /unlink` `{workspace?, session?, from, to}` | Remove a manual link (matched both ways); with `workspace=__global__` the link's own bucket is resolved from the endpoints |

Error responses carry `{ ok: false, error, code, params? }`: `error` keeps the Chinese text (old clients/logs), while `code` is a stable machine id the UI translates into the configured language (e.g. `workspaceMissing`, `nativeHandoff`, `storageWrite`). `/turns` entries add `userClipped` / `assistantClipped` / `assistantReasoning` flags; the clip/reasoning markers render client-side in that language.

## Development

```bash
npm run build    # tsc host + tsdown client (uses the DSH checkout toolchain)
npm test         # pretest builds, then runs all unit tests
```

The build borrows tsc/tsdown from a DSH source checkout: `export DSH_CHECKOUT=<dsh source dir>` (build.sh auto-probes `~/dsh-harness` and other common paths).

| Module | Role |
|---|---|
| `src/index.ts` | host: session table assembly (stat comparison / incremental merge / worker build scheduling) + API routes |
| `src/parse.ts` | pure: session-log parsing (no plugin dependencies) |
| `src/logfile.ts` | pure: zstd frame scanning and decoding (first frame / last frame / complete prefix) |
| `src/record.ts` | pure: index records (whole-log build, incremental merge, signature column packing) |
| `src/index-store.ts` | pure: index-file read/write and validation |
| `src/build.ts` · `src/worker.ts` · `src/pool.ts` | whole-log builds on worker threads and the thread pool |
| `src/geometry/layout.ts` | pure: layout (metrics and coordinates) |
| `src/geometry/lineage.ts` | pure: merged-lineage semantics |
| `src/geometry/routing.ts` | pure: orthogonal obstacle-avoiding routing |
| `src/client/index.ts` | UI — components, dragging, details, rendering |
| `test/*.test.mjs` | unit tests (node:test, importing the built `lib/`) |

Loading strategy: the index lives per workspace in `<storage_dir>/index/<bucket>.json` (default `~/.dsh/session-timeline/index/`). Each request only `stat`s the session files and compares `(size, mtimeMs)` — unchanged files use their record as is; a file that grew has only its head and tail read, the appended frames decoded and merged into the record; files without a record, same-length rewrites and appends beyond 256 KB per file or 1 MB per request are rebuilt from the whole log on a worker thread, with a skeleton + `partial: true` answered meanwhile. Config `workers`: `-1` (default) picks `min(4, CPUs − 1)` threads, `0` disables threads (synchronous build inside the request, the previous behavior), `N` sets the count; when a thread cannot start it falls back to the synchronous build. Bump `INDEX_VERSION` in `src/index-store.ts` whenever parsing semantics change (the old index is discarded and rebuilt).

When touching the A*/layout geometry, read the "three historical pitfalls" comment atop `src/geometry/*.ts` first; verify with `npm test` before browser DOM sampling (SVG path V/H are single-coordinate commands — parsing them as x,y pairs gives false alarms).

Quality gates (ub-mode targeted CRAP + duplication): `bash scripts/gate.sh` — scope, tool install and the current baseline are in [docs/gates.md](docs/gates.md).

Commit-time fast gate (sub-second, only looks at git-changed files): activate the pre-commit hook once with `git config core.hooksPath scripts/githooks` — it runs crapper (CRAP < 10, reusing on-disk LCOV when fresh) and always dryer (duplication < 0.82); with stale coverage it only prints the complexity report without blocking, and missing tools warn and let the commit pass. CI runs tests + LCOV + the same thresholds on push/PR ([.github/workflows/ci.yml](.github/workflows/ci.yml), no build, `lib/` is committed).

## Distribution

- **npm (primary channel)**: `@columforge/session-timeline` on public npm, prebuilt install (`publishConfig.access=public`). Community catalogs (e.g. awesome-dsh-plugin) build their `index.json` from npm data, so the plugin is picked up into DSH Discover once published
- **Market index**: `https://columforge.github.io/dsh-session-timeline/market-index.json` (GitHub Pages, served from `market-index.json` on master); version entries are `source.type: npm`, i.e. the version published to npm
- **git source (backup channel)**: a command-line install of `git+https://…#<commit>` pinned to a fixed GitHub commit; DSH installs that commit as a bundle (`lib/` is committed, so no build and no npm are needed)
- **GitHub Releases**: every version ships an `npm pack` tgz (an extract-and-install local directory, also useful for offline distribution)
- Release title/body and publishing rules: [docs/release-notes-style.md](docs/release-notes-style.md)

## License

[BSD-3-Clause](LICENSE)
