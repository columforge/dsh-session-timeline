# dsh-session-timeline

[![npm](https://img.shields.io/npm/v/@columforge/session-timeline)](https://www.npmjs.com/package/@columforge/session-timeline)
[![CI](https://github.com/columforge/dsh-session-timeline/actions/workflows/ci.yml/badge.svg)](https://github.com/columforge/dsh-session-timeline/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-BSD--3--Clause-blue)](LICENSE)
[![DSH](https://img.shields.io/badge/DSH-%3E%3D%200.1.3--alpha.1%20%3C%202.0.0-informational)](README.en.md#dsh-version-support)

English | [中文](README.md)

**A DSH (DeepSeek Harness) right-sidebar plugin: Macro Mixed Timeline Feed ⇄ Micro Local Subgraph View.**
Purpose-built for narrow sidebars — scan a workspace's sessions via a daily activity heatmap scrubber and virtualized mixed feed, then drill into any lineage chain for a compact layered DAG, an honest turn-to-successor bridge, and full turn-by-turn dialog inspection. Read-only over session logs — install and go.

![Macro mixed timeline feed and daily activity heatmap](docs/images/en/timeline-overview.png)

Once a workspace accumulates sessions, a flat sidebar list cannot answer questions like: which session did this one hand off from, which turn was it forked from, and which session called handoff without a successor? session-timeline reads DSH session logs directly, clusters connected lineage chains into summary cards alongside compact standalone rows, and lets you drill into a focused local subgraph on click.

[Highlights](#highlights) · [Features](#features) · [Installation](#installation) · [Usage](#usage) · [How it works](#how-it-works) · [Performance](#performance) · [Configuration](#configuration) · [Version support](#dsh-version-support) · [Data and privacy](#data-and-privacy) · [API](#api) · [Development](#development)

## Highlights

**Macro mixed feed + daily heatmap scrubber.** Connected handoff, fork, and manual-link components cluster into chain cards (with an inline SVG mini-preview, session count, and `⑂` branch badge), while standalone sessions stay crisp single-line rows — all inside a variable-height virtualized scroll list. A 24px daily activity heatmap at the top shows session intensity by day and jumps straight to any date on click.

**Drill into a focused local subgraph.** Click any chain card or session row to open a compact layered DAG (≤220px height, Bezier edges; large chains with >15 nodes automatically window to ±3 hops around the focused node). Returning via the breadcrumb (`← All sessions`) or `Esc` restores your exact scroll offset and focused feed item.

![Micro layered DAG subgraph and lineage edges](docs/images/en/timeline-lineage.png)

*Micro subgraph view: solid blue = handoff chain, solid purple = fork branch, dashed orange = manual link.*

**Honest turn-to-successor bidirectional bridge.** The detail pane below the DAG provides a horizontal turn strip (≥24×24px hit targets), `MarkdownText` rendering matching the main conversation, live `turnOutline` refresh, and **Locate** jump:
- Native **fork** children map deterministically to their exact parent turn via `forkMarkerSeq` against `turnSeqs`;
- Unambiguous 1:1 native **handoffs** map directly;
- Multi-to-multi handoffs and manual links highlight candidate sets without fabricating 1:1 edges.

![Detail pane turn strip, bidirectional bridge, and Markdown dialog](docs/images/en/timeline-detail.png)

**All-workspaces view & keyboard-first accessibility.** In **All workspaces** mode, each feed item carries a deterministic 3px workspace color bar with a workspace filter popover. Panel-scoped keyboard navigation (`↑`/`↓`/`Enter`/`Esc`) never hijacks global host shortcuts, paired with WCAG 2.1 light/dark contrast tokens, `:focus-visible` focus rings, and `prefers-reduced-motion` / `prefers-reduced-transparency` support.

![All-workspaces unified feed and workspace filter](docs/images/en/timeline-lane-filter.png)

**Opens without waiting, read-only, nothing uploaded.** Persistent index + appended-frame-only zstd decoding + worker-thread background builds return a skeleton immediately after a host restart (measured on one machine: 36 ms for the largest workspace, 0.37 s for all workspaces). Never modifies session storage or uploads data.

## Features

| Capability | Description |
|---|---|
| Macro mixed feed | Lineage chain cards (mini SVG preview + session count + `⑂` branch count) mixed with compact standalone session rows in a variable-height virtualized scroll list |
| Daily heatmap scrubber | Top 24px daily activity bars (height & opacity scaled by daily volume); live date indicator tracks hover or scroll position; click any bar to jump to that day |
| Micro layered DAG | Click any item to inspect its local subgraph (≤220px height, Bezier curves, double-click any node to switch sessions); >15-node chains window to ±3 hops around focus |
| Lineage visualization | Solid blue = handoff chain (non-fork single child); solid purple = branch (fan-out or any fork child — forks always render as branches); dashed orange = manual link |
| Handoff pending hints | Purple frame = called the handoff skill with no predecessor (awaiting parent); gold frame = invoked handoff with no successor (awaiting child) |
| Turn-to-successor bridge | Hover or click a turn button to highlight linked successors and edges in the DAG; click an outgoing edge to focus its triggering turn (exact for forks & 1:1 handoffs, set highlight for ambiguous pairs) |
| Detail pane & Locate | Collapsible `MarkdownText` dialog reader with live `turnOutline` updates; **Locate** switches to the session and pages history via official `loadThrough` to the selected turn |
| Workspace switch & filter | Switch to a specific workspace or **All workspaces** (each workspace gets a unique non-colliding color shared across the 3px accent bar, filter dots, and stacked heatmap bars); tab title shares the `/list` snapshot cache |
| Archived, scheduled & rewind marks | Archived sessions (including all-archived chains and DAG nodes) render with crisp dashed frames; scheduled task sessions display DSH's native outline clock icon before the title; rewound (`origin:'rewind'`) child sessions carry a "rewind" tag |
| Keyboard & accessibility | Panel-scoped `↑`/`↓`, `Enter` to drill in, `Esc` to return with exact scroll & focus restoration; WCAG 2.1 contrast tokens and reduced-motion/transparency compliance |
| UI language | Follows DSH's configured language live (中文 / English / 日本語 / Español / Français / Deutsch / Русский / Português) |

## Installation

Prerequisite: DSH (DeepSeek Harness ≥ v0.1.3-alpha.1) installed and running; see [DSH version support](#dsh-version-support).

```bash
dsh plugin --profile web add @columforge/session-timeline
```

Or enter `@columforge/session-timeline` under **Add plugin** on the DSH Plugins page. Once installed, the right sidebar gains a **Session Timeline** tab.

<details>
<summary>Other ways to install</summary>

**Market index** — add this index URL under DSH **Plugins → Discover**; the newest entry is the version published to npm:

```
https://columforge.github.io/dsh-session-timeline/market-index.json
```

**git source (backup channel)** — command-line install; `<commit>` is the commit the version tag points to (e.g. `v0.2.0`):

```bash
dsh plugin --profile web add "git+https://github.com/columforge/dsh-session-timeline.git#<commit>"
```

**Release tarball** — download the `.tgz` from [GitHub Releases](https://github.com/columforge/dsh-session-timeline/releases), extract it, and enter the **local path of the extracted directory** under **Add plugin**.

**Build from source** (developers):

```bash
git clone https://github.com/columforge/dsh-session-timeline.git
cd dsh-session-timeline
npm run build        # needs DSH_CHECKOUT pointing at a DSH source checkout (see "Development")
```

Then enter this directory as the local path under **Add plugin**.

</details>

## Usage

### Quick reference

| Action | Effect |
|---|---|
| **Click** a chain card or session row | Enter Micro Subgraph View to inspect the DAG, turn strip, and dialog |
| **Double-click** a session row or DAG node | Switch straight to that session (works across workspaces) |
| **Press & drag** a session onto another | Create a manual link (floating ghost card + curved dashed orange arrow that reverses automatically by creation time; hover over a multi-session chain card for 220ms to expand its member nodes as drop targets; releasing outside smoothly springs back) |
| **Click** a day bar in the top heatmap | Scroll the Macro Feed directly to the first item on that date |
| **Hover / click** a turn button | Inspect that turn's dialog and highlight linked successors/edges in the DAG |
| **Click** an outgoing edge in the DAG | Focus the parent turn that triggered that successor |
| **`↑` / `↓` / `Enter` inside the panel** | Move focus through the Macro Feed and drill into the focused item |
| **Click `← All sessions` or press `Esc`** | Return to the Macro Feed with exact scroll position and focus restored |

### Views and filters

- **Workspace selector**: follows the current session's workspace by default (labeled by workspace name), or switches to any other workspace / **All workspaces** (items show a 3px workspace accent bar and can be filtered via the header popover).
- **Sort & direction**: sort by **Last activity (default)** or **Creation time**, ordered **Newest first (default)** or **Oldest first**.
- **Archived sessions**: toggle **Show all sessions (default; dashed border)** or **Hide archived sessions**; the tab-title count always matches what is visible.

### Lineage rules

- **Scope**: top-level sessions only (`session-` prefix; subagent sessions are excluded).
  Since DSH rc.4, side-chat sessions (header `origin:'side'`) are excluded too — they are managed from the source session's side-chat panel.
- **Connected clustering**: native edges (handoff / fork) and manual links are merged into undirected connected components — components with ≥2 nodes render as chain cards, singletons as compact rows. Branch detection and `⑂` badges are computed over the merged graph.
- **Edge class (since 0.1.1)**: an edge to a fork child (carrying its own `inherited:true` end-seed marker) always renders as a **branch** (solid purple), even as an only child; solid blue is reserved for non-fork handoff chains. Rewound children (`origin:'rewind'`, replacing their archived source) take no part in native edges: they render as edge-less roots and never count toward the parent's fan-out.
- **Native fork lineage inference**: since DSH v0.2.2-alpha.2 ordinary forks no longer write `parentSession`; the plugin recovers lineage from the child's last `session/end-seed` (`inherited:true`) prefix length via `(type,seq,time)` prefix-signature matching within the same workspace (earliest log `createdAt` tie-break). No match means no edge — nothing is invented.
- **Mutually exclusive tags**: the `handoff` tag appears only when a session actually invoked the handoff skill or started from a non-fork handoff seed; fork children never receive the handoff tag even when `isSeeded:true`; rewound children take precedence with the "rewind" tag.
- **Manual links**: press and drag any session card onto another in either the Macro Feed or Micro Subgraph (with a floating ghost card, chronologically directional dashed orange arrow, smooth spring-back on cancel, and spring-loaded in-place expansion of multi-session chain cards). Existing manual links appear in orange in the Micro View's lineage row with an inline `✕` button to unlink immediately.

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

Session logs are append-only zstd frames (DSH writes one frame per flush), so incremental updates only decode newly appended frames. The skeleton is assembled from the first and last frames (placeholder titles) and filled in automatically once the background build finishes. The index is a pure cache: deleting it, corrupting it, or bumping `INDEX_VERSION` rebuilds it automatically. Manual links live separately in `~/.dsh/session-timeline/<bucket>.json`.

## Performance

| Scenario | ≤ 0.1.1 | 0.1.2+ |
|---|---|---|
| First open after a host restart (largest workspace) | 5.8 s, blocking the DSH host's event loop meanwhile | skeleton in 36 ms, filled in after about 0.7 s |
| First open after a host restart (all workspaces) | about 15 s — beyond the panel's 15 s request timeout | skeleton in 0.37 s, filled in after about 1.9 s |
| Every later open | same as above (in-memory only, cleared on restart) | first response median 1.9 ms, max 27.6 ms |
| A session that keeps growing | the whole file is decompressed again on every poll | only the appended zstd frames are decoded |

Measured on one machine (2026-11-25): 23 workspaces, 2,005 session logs, 662 MB compressed; the index totals about 6 MB. On the client, variable-height virtual slicing (`computeVirtualSlice`) and O(V+E) union-find clustering (`buildChainFeed`) keep 5,000-node workspaces responsive in milliseconds.

## Configuration

| Option | Default | Description |
|---|---|---|
| `storage_dir` | empty (i.e. `~/.dsh/session-timeline`) | Directory for manual links and the index |
| `workers` | `-1` | Background build threads: `-1` = `min(4, CPUs − 1)`, `0` = off (synchronous build inside the request), `N` = fixed count; falls back to synchronous build if threads cannot start |

## DSH version support

Installation constraints: `package.json` declares `engines.dsh = ">=0.1.3-alpha.1 <2.0.0"` plus peerDependencies (`@deepseek-ai/dsh-host-webserver` / `@deepseek-ai/dsh-client-ui-slots` `>=0.0.1-rc <2`, `@deepseek-ai/cordis` `>=4.0.0-rc <5`, `@deepseek-ai/schemastery` `^3.18.0`; since DSH ≥ v0.3.0-rc these dependencies ship under the `@deepseek-ai/` scope).

| DSH version | session-timeline version | Fork lineage detection |
|---|---|---|
| `≥ v0.3.0-rc.4` | **`≥ 0.2.2`** | scoped peers (`@deepseek-ai/cordis`・`@deepseek-ai/schemastery`) + five-row client inject + origin awareness (side chats excluded, rewind marks); verified on rc.4 throughout this repository's development |
| `≥ v0.2.3-alpha.2` | **`≥ 0.1.1`** | inference only; `≥ 0.1.1` is required for fork edges to render as **branches** (solid purple) with mutually exclusive fork/handoff tags. Storage format verified unchanged (`session.v4.jsonl.zstd`) |
| `≥ v0.2.2-alpha.2` | **`≥ 0.0.32`** | inference only — upstream b096659245 stopped writing `parentSession` for ordinary forks. **Plugin ≤ 0.0.31 shows no fork lineage in this range**; upgrading restores it without data migration |
| `v0.1.7-alpha.1` ≤ X `< v0.2.2-alpha.2` | `≥ 0.0.18` | both paths in parallel: header `parentSession` + inherited-prefix inference (0.0.32+) |
| `v0.1.3-alpha.1` ≤ X `< v0.1.7-alpha.1` | `≥ 0.0.18` | header `parentSession` path only |
| `< v0.1.3-alpha.1` | — (unsupported) | ❌ unsupported: pre-v4 formats without `session.v4.jsonl.zstd` |

- **Upgrade rule**: when DSH moves to `≥ v0.3.0-rc.4`, upgrade the plugin to `≥ 0.2.2`; when DSH moves to `≥ v0.2.3-alpha.2`, upgrade the plugin to `≥ 0.1.1`; within `≥ v0.2.2-alpha.2` use `≥ 0.0.32`; across all other supported ranges the plugin is backward compatible.

## Data and privacy

- **Read-only** scan of `~/.dsh/sessions/<bucket>/<sessionId>/session.v4.jsonl.zstd`: unindexed files are parsed once on a worker thread; subsequent requests only `stat` files and decode appended zstd frames when a file grows. Child sessions (not `session-*`) are excluded from `/list`.
- **Derived index**: `~/.dsh/session-timeline/index/<bucket>.json` (session records) and `<bucket>.sig.json` (signatures) — a pure cache, rebuilt automatically when deleted.
- **Read-only archive state**: read from the workspace registry's archive set (falling back to `~/.dsh/storages/workspace.json` `global.archivedSessionIds`).
- **Manual links**: stored per workspace at `~/.dsh/session-timeline/<bucket>.json`.
- Nothing is uploaded; session storage is never modified.

## API

Route prefix `/session-timeline/api`:

| Endpoint | Description |
|---|---|
| `GET /workspaces` | Workspace list `{ ok, workspaces: [{bucket, cwd, sessions, newest}] }` |
| `GET /list?workspace=<bucket\|__global__>&session=<id>` | Nodes (+ `archived` flag; an `origin` field appears for `rewind` (or `session-`-prefixed `subagent`) sessions; side chats never appear in the node list) + native edges + manual links; returns skeletons with `partial: true, build: { done, total }` while building |
| `GET /turns?session=<id>&workspace=<bucket>&turn=N` | Turn details (non-empty sessions include `turnSeqs` for deterministic fork-turn mapping; `&turn=N` fetches a single turn on demand) |
| `POST /link` `{workspace?, session?, from, to}` | Create a manual link (direction normalized by creation time, idempotent); `workspace=__global__` resolves each endpoint back to its own bucket and rejects cross-workspace pairs (`crossWorkspace`); a side-chat endpoint is rejected with `notTopLevel` |
| `POST /unlink` `{workspace?, session?, from, to}` | Remove a manual link (matched both ways); `workspace=__global__` resolves the bucket from endpoints |

Error responses carry `{ ok: false, error, code, params? }`: `error` keeps the Chinese fallback text while `code` is a stable machine id translated client-side. `/turns` entries include `userClipped` / `assistantClipped` / `assistantReasoning` flags rendered in the active language.

## Development

```bash
npm run build    # tsc host + tsdown client (uses the DSH checkout toolchain)
npm test         # pretest builds, then runs all unit tests
```

The build borrows `tsc`/`tsdown` from a DSH source checkout: `export DSH_CHECKOUT=<dsh source dir>` (`scripts/build.sh` auto-probes `~/dsh-harness` and other common paths).

| Module | Role |
|---|---|
| `src/index.ts` | host: session table assembly (stat comparison / incremental merge / worker scheduling) + API routes |
| `src/parse.ts` · `src/turns.ts` | pure: session-log parsing, handoff scanning, and turn extraction |
| `src/lineage-infer.ts` | pure: inherited-prefix signature matching for fork lineage inference |
| `src/logfile.ts` · `src/record.ts` · `src/index-store.ts` | pure: zstd frame decoding, index record build/merge, and store validation |
| `src/build.ts` · `src/worker.ts` · `src/pool.ts` | worker-thread whole-log builds and thread pool |
| `src/geometry/chains.ts` | pure: O(V+E) union-find chain clustering, mixed feed sorting, and daily heatmap aggregation |
| `src/geometry/subgraph.ts` | pure: compact layered DAG layout, Bezier paths, ±3-hop focus windowing, and turn-to-successor bridge |
| `src/geometry/virtual.ts` | pure: variable-height virtual scroll slicing, date offset lookup, and workspace accents |
| `src/geometry/tokens.ts` · `src/geometry/lineage.ts` | pure: WCAG 2.1 light/dark semantic tokens and merged-lineage degree/branch semantics |
| `src/client/index.ts` · `src/client/micro-view.ts` · `src/client/drag-link.ts` | UI: Macro Feed, daily heatmap scrubber, Micro Subgraph DAG, drag-to-link overlay, and dialog reader |
| `src/client/shared.ts` · `src/client/styles.ts` · `src/client/locales.ts` | UI foundations: shared helpers, scoped styles, and 8-language dictionaries |
| `test/*.test.mjs` | unit tests (`node:test`, importing the built `lib/`) |

> `src/client/gravity-pool.ts` and the `toy.*` dictionary keys are the retained implementation of a hidden easter egg (v0.2.1); nothing wires them into the UI today.

Quality gates (ub-mode targeted CRAP < 10 + duplication < 0.82): `bash scripts/gate.sh` — scope, tool install, and baseline are in [docs/gates.md](docs/gates.md).

Commit-time fast gate (sub-second, git-changed files only): activate with `git config core.hooksPath scripts/githooks`. CI runs tests + LCOV + the same thresholds on push/PR ([.github/workflows/ci.yml](.github/workflows/ci.yml)).

## Distribution

- **npm (primary channel)**: `@columforge/session-timeline` on public npm, prebuilt install (`publishConfig.access=public`)
- **Market index**: `https://columforge.github.io/dsh-session-timeline/market-index.json` (GitHub Pages, served from `market-index.json` on master)
- **git source (backup channel)**: `git+https://github.com/columforge/dsh-session-timeline.git#<commit>` (`lib/` is committed; no build required)
- **GitHub Releases**: every version ships an `npm pack` `.tgz`
- Release title/body and publishing rules: [docs/release-notes-style.md](docs/release-notes-style.md)

## License

[BSD-3-Clause](LICENSE)
