/**
 * Compact layered DAG layout, O(1) Bezier edge routing, focus-window slicing,
 * and honest turn-to-successor bridge computation (pure functions, no React/DOM deps).
 */
import type { LineageEdge, LineageLink } from './lineage.js'

export const SUB_NODE_W = 136
export const SUB_NODE_H = 54
export const SUB_COL_GAP = 38
export const SUB_ROW_GAP = 14
export const SUB_PAD_X = 16
export const SUB_PAD_Y = 16
export const MAX_FULL_SUBGRAPH_NODES = 15

export interface SubgraphNode {
  id: string
  createdAt: number
  forkMarkerSeq?: number | null
  handoffHits?: readonly { seq: number; at: number; turn: number }[]
}

export interface NodeBox {
  id: string
  layer: number
  row: number
  x: number
  y: number
}

export interface SubgraphLayout<T extends SubgraphNode = SubgraphNode> {
  nodes: T[]
  edges: LineageEdge[]
  manualLinks: LineageLink[]
  boxById: Map<string, NodeBox>
  innerW: number
  innerH: number
  windowed: boolean
  hiddenCount: number
}

function addUndirectedEdge(adj: Map<string, string[]>, u: string, v: string): void {
  const list = adj.get(u)
  if (list === undefined) adj.set(u, [v])
  else list.push(v)
}

function buildUndirectedAdj(
  nodeIds: Set<string>,
  edges: readonly LineageEdge[],
  links: readonly LineageLink[],
): Map<string, string[]> {
  const adj = new Map<string, string[]>()
  for (const p of [...edges, ...links]) {
    if (p.from === p.to || !nodeIds.has(p.from) || !nodeIds.has(p.to)) continue
    addUndirectedEdge(adj, p.from, p.to)
    addUndirectedEdge(adj, p.to, p.from)
  }
  return adj
}

function pickAnchorId<T extends SubgraphNode>(nodes: readonly T[], focusId: string | undefined): string {
  if (focusId !== undefined && nodes.some((n) => n.id === focusId)) return focusId
  return nodes[0]!.id
}

function enqueueNeighbors(
  neighbors: readonly string[],
  nextDist: number,
  dist: Map<string, number>,
  queue: string[],
  maxNodes: number,
): void {
  for (const next of neighbors) {
    if (dist.has(next)) continue
    dist.set(next, nextDist)
    queue.push(next)
    if (dist.size >= maxNodes) break
  }
}

function collectBfsSet(
  anchor: string,
  adj: Map<string, string[]>,
  maxNodes: number,
  maxHops: number,
): Map<string, number> {
  const dist = new Map<string, number>([[anchor, 0]])
  const queue: string[] = [anchor]
  for (let head = 0; head < queue.length && dist.size < maxNodes; head += 1) {
    const cur = queue[head]!
    const d = dist.get(cur) ?? 0
    if (d < maxHops) enqueueNeighbors(adj.get(cur) ?? [], d + 1, dist, queue, maxNodes)
  }
  return dist
}

/** BFS slice around `focusId` within `maxHops`, capped at `maxNodes`. */
export function sliceFocusWindow<T extends SubgraphNode>(
  nodes: readonly T[],
  edges: readonly LineageEdge[],
  links: readonly LineageLink[],
  focusId: string | undefined,
  maxNodes = MAX_FULL_SUBGRAPH_NODES,
  maxHops = 3,
): { nodes: T[]; windowed: boolean; hiddenCount: number } {
  if (nodes.length <= maxNodes) return { nodes: [...nodes], windowed: false, hiddenCount: 0 }
  const anchor = pickAnchorId(nodes, focusId)
  const adj = buildUndirectedAdj(new Set(nodes.map((n) => n.id)), edges, links)
  const dist = collectBfsSet(anchor, adj, maxNodes, maxHops)
  const picked = nodes.filter((n) => dist.has(n.id))
  return { nodes: picked, windowed: true, hiddenCount: nodes.length - picked.length }
}

function buildForwardAdj(
  order: Map<string, number>,
  allPairs: readonly { from: string; to: string }[],
): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const p of allPairs) {
    const fi = order.get(p.from)
    const ti = order.get(p.to)
    if (fi === undefined || ti === undefined || fi >= ti) continue
    addUndirectedEdge(out, p.from, p.to)
  }
  return out
}

function relaxForwardLayers<T extends SubgraphNode>(
  byTime: readonly T[],
  out: Map<string, string[]>,
): Map<string, number> {
  const layer = new Map<string, number>()
  for (const n of byTime) layer.set(n.id, 0)
  for (const n of byTime) {
    const nextL = (layer.get(n.id) ?? 0) + 1
    for (const child of out.get(n.id) ?? []) {
      if ((layer.get(child) ?? 0) < nextL) layer.set(child, nextL)
    }
  }
  return layer
}

/** Compute longest-path layers over forward edges (cycles safely ignored). */
function assignLayers<T extends SubgraphNode>(
  nodes: readonly T[],
  allPairs: readonly { from: string; to: string }[],
): Map<string, number> {
  const byTime = [...nodes].sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))
  const order = new Map<string, number>()
  byTime.forEach((n, idx) => order.set(n.id, idx))
  return relaxForwardLayers(byTime, buildForwardAdj(order, allPairs))
}

function groupByLayer<T extends SubgraphNode>(
  nodes: readonly T[],
  layerOf: Map<string, number>,
): T[][] {
  let maxL = 0
  for (const l of layerOf.values()) if (l > maxL) maxL = l
  const cols: T[][] = Array.from({ length: maxL + 1 }, () => [])
  for (const n of nodes) cols[layerOf.get(n.id) ?? 0]!.push(n)
  for (const col of cols) col.sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))
  return cols
}

export function computeSubgraphLayout<T extends SubgraphNode>(
  nodesIn: readonly T[],
  edgesIn: readonly LineageEdge[],
  linksIn: readonly LineageLink[],
  focusId?: string,
  maxNodes = MAX_FULL_SUBGRAPH_NODES,
): SubgraphLayout<T> {
  const sliced = sliceFocusWindow(nodesIn, edgesIn, linksIn, focusId, maxNodes)
  const visibleIds = new Set(sliced.nodes.map((n) => n.id))
  const edges = edgesIn.filter((e) => visibleIds.has(e.from) && visibleIds.has(e.to))
  const manualLinks = linksIn.filter((l) => visibleIds.has(l.from) && visibleIds.has(l.to))

  const layerOf = assignLayers(sliced.nodes, [...edges, ...manualLinks])
  const cols = groupByLayer(sliced.nodes, layerOf)
  const boxById = new Map<string, NodeBox>()
  let maxRows = 1

  cols.forEach((col, layer) => {
    if (col.length > maxRows) maxRows = col.length
    col.forEach((n, row) => {
      boxById.set(n.id, {
        id: n.id,
        layer,
        row,
        x: SUB_PAD_X + layer * (SUB_NODE_W + SUB_COL_GAP),
        y: SUB_PAD_Y + row * (SUB_NODE_H + SUB_ROW_GAP),
      })
    })
  })

  const colCount = Math.max(cols.length, 1)
  return {
    nodes: sliced.nodes,
    edges,
    manualLinks,
    boxById,
    innerW: SUB_PAD_X * 2 + colCount * SUB_NODE_W + (colCount - 1) * SUB_COL_GAP,
    innerH: SUB_PAD_Y * 2 + maxRows * SUB_NODE_H + (maxRows - 1) * SUB_ROW_GAP,
    windowed: sliced.windowed,
    hiddenCount: sliced.hiddenCount,
  }
}

/** O(1) deterministic cubic Bezier path between two layered subgraph boxes. */
export function subgraphEdgePath(from: NodeBox, to: NodeBox, step = 0): string {
  const forward = to.layer > from.layer
  const sx = forward ? from.x + SUB_NODE_W : from.x
  const sy = from.y + SUB_NODE_H / 2
  const tx = forward ? to.x : to.x + SUB_NODE_W
  const ty = to.y + SUB_NODE_H / 2
  const span = Math.max(Math.abs(tx - sx) * 0.45, 24)
  const dir = forward ? 1 : -1
  const laneArc = to.layer - from.layer > 1 && from.row === to.row ? ((step % 2 === 0 ? -1 : 1) * 18) : 0
  const cx1 = sx + dir * span
  const cy1 = sy + laneArc
  const cx2 = tx - dir * span
  const cy2 = ty + laneArc
  return `M ${sx} ${sy} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${tx} ${ty}`
}

/* ---- Honest Turn-to-Successor Bridge ---- */

export interface ExactBridgeLink {
  turn: number
  targetId: string
  kind: 'exact-fork' | 'exact-1to1'
}

export interface TurnBridge {
  exactLinks: ExactBridgeLink[]
  ambiguousTurns: Set<number>
  ambiguousTargets: Set<string>
}

/** Map a fork child's `forkMarkerSeq` to the 1-based parent turn where the fork cut sits. */
export function forkTurnOf(turnSeqs: readonly number[], forkMarkerSeq: number | null | undefined): number | null {
  if (forkMarkerSeq === null || forkMarkerSeq === undefined || turnSeqs.length === 0) return null
  if (forkMarkerSeq < turnSeqs[0]!) return null
  let lo = 0
  let hi = turnSeqs.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (turnSeqs[mid]! <= forkMarkerSeq) lo = mid
    else hi = mid - 1
  }
  return lo + 1
}

function addAmbiguousHandoffs(
  hits: readonly { turn: number }[],
  handoffChildren: readonly string[],
  ambiguousTurns: Set<number>,
  ambiguousTargets: Set<string>,
): void {
  for (const hit of hits) ambiguousTurns.add(hit.turn)
  for (const id of handoffChildren) ambiguousTargets.add(id)
}

/**
 * Build honest turn-to-successor links:
 * - Native fork children map 100% deterministically via forkMarkerSeq vs parent turnSeqs;
 * - Native handoff children map 1:1 ONLY when parent has 1 handoffHit and 1 native handoff child;
 * - Multi-to-multi handoffs and manual links stay in ambiguous sets (set highlight, no fabricated 1:1 line).
 */
export function buildTurnBridge(
  parentHits: readonly { turn: number }[],
  parentTurnSeqs: readonly number[],
  outEdges: readonly { to: string }[],
  manualOutLinks: readonly { to: string }[],
  childForkMarkerOf: (id: string) => number | null | undefined,
): TurnBridge {
  const exactLinks: ExactBridgeLink[] = []
  const ambiguousTurns = new Set<number>()
  const ambiguousTargets = new Set<string>()
  const handoffChildren: string[] = []

  for (const e of outEdges) {
    const marker = childForkMarkerOf(e.to)
    const forkTurn = forkTurnOf(parentTurnSeqs, marker)
    if (forkTurn !== null) exactLinks.push({ turn: forkTurn, targetId: e.to, kind: 'exact-fork' })
    else if (marker == null) handoffChildren.push(e.to)
    else ambiguousTargets.add(e.to)
  }

  if (parentHits.length === 1 && handoffChildren.length === 1) {
    exactLinks.push({ turn: parentHits[0]!.turn, targetId: handoffChildren[0]!, kind: 'exact-1to1' })
  } else if (handoffChildren.length > 0) {
    addAmbiguousHandoffs(parentHits, handoffChildren, ambiguousTurns, ambiguousTargets)
  }

  for (const l of manualOutLinks) ambiguousTargets.add(l.to)
  return { exactLinks, ambiguousTurns, ambiguousTargets }
}
