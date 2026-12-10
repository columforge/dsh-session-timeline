/**
 * Connected-component chain clustering, mixed timeline feed sorting, and daily
 * activity heatmap aggregation (pure functions, no React/DOM deps).
 */
import { lineageDegrees, type LineageDegree, type LineageEdge, type LineageLink } from './lineage.js'

export interface ChainNode {
  id: string
  createdAt: number
  lastAt: number
  bucket: string
  handoffFirst?: boolean
  handoffUsed?: boolean
}

export interface ChainGroup<T extends ChainNode = ChainNode> {
  id: string
  nodes: T[]
  edges: LineageEdge[]
  manualLinks: LineageLink[]
  isChain: boolean
  head: T
  tail: T
  earliestAt: number
  latestAt: number
  awaitParent: boolean
  awaitChild: boolean
  branchCount: number
}

export interface DayBucket {
  dateKey: string
  startMs: number
  count: number
  chainCount: number
  /** Normalized intensity in 0..1 (0 when count === 0). */
  intensity: number
  /** Per-workspace session counts for this day (sorted by bucket for stable stacked coloring). */
  buckets: { bucket: string; count: number }[]
}

export interface ChainFeed<T extends ChainNode = ChainNode> {
  items: ChainGroup<T>[]
  chainById: Map<string, ChainGroup<T>>
  chainOfNode: Map<string, string>
  heatmap: DayBucket[]
}

/** Disjoint-set find with path halving. */
function findRoot(parent: Map<string, string>, id: string): string {
  let cur = id
  while (true) {
    const p = parent.get(cur)
    if (p === undefined || p === cur) return cur
    const gp = parent.get(p)
    if (gp !== undefined && gp !== p) parent.set(cur, gp)
    cur = p
  }
}

function unionIds(parent: Map<string, string>, a: string, b: string): void {
  const ra = findRoot(parent, a)
  const rb = findRoot(parent, b)
  if (ra === rb) return
  if (ra < rb) parent.set(rb, ra)
  else parent.set(ra, rb)
}

function pad2(n: number): string {
  return n < 10 ? '0' + String(n) : String(n)
}

export function dayKeyOf(ms: number): string {
  const d = new Date(ms)
  return String(d.getFullYear()) + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate())
}

function dayStartMs(ms: number): number {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

function filterValidEdges<E extends { from: string; to: string }>(
  list: readonly E[],
  nodeIds: Set<string>,
): E[] {
  return list.filter((e) => e.from !== e.to && nodeIds.has(e.from) && nodeIds.has(e.to))
}

function buildUnionParent<T extends ChainNode>(
  nodes: readonly T[],
  edges: readonly LineageEdge[],
  links: readonly LineageLink[],
): Map<string, string> {
  const parent = new Map<string, string>()
  for (const n of nodes) parent.set(n.id, n.id)
  for (const e of edges) unionIds(parent, e.from, e.to)
  for (const l of links) unionIds(parent, l.from, l.to)
  return parent
}

function groupNodesByComponent<T extends ChainNode>(
  nodes: readonly T[],
  parent: Map<string, string>,
): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const n of nodes) {
    const root = findRoot(parent, n.id)
    const list = groups.get(root)
    if (list === undefined) groups.set(root, [n])
    else list.push(n)
  }
  return groups
}

function distributeEdges<E extends { from: string; to: string }>(
  list: readonly E[],
  rootOf: (id: string) => string,
): Map<string, E[]> {
  const out = new Map<string, E[]>()
  for (const e of list) {
    const root = rootOf(e.from)
    const arr = out.get(root)
    if (arr === undefined) out.set(root, [e])
    else arr.push(e)
  }
  return out
}

function sortByCreatedAsc<T extends ChainNode>(list: T[]): T[] {
  return [...list].sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))
}

function nodeTime<T extends ChainNode>(n: T, sortBy: 'createdAt' | 'lastAt'): number {
  return sortBy === 'createdAt' ? n.createdAt : n.lastAt
}

function isAwaitParent(n: ChainNode, deg: LineageDegree | undefined): boolean {
  return n.handoffFirst === true && (deg?.in ?? 0) === 0
}

function isAwaitChild(n: ChainNode, deg: LineageDegree | undefined): boolean {
  return n.handoffUsed === true && (deg?.out ?? 0) === 0
}

function collectGroupStats<T extends ChainNode>(
  ordered: readonly T[],
  sortBy: 'createdAt' | 'lastAt',
  degrees: Map<string, LineageDegree>,
): { tail: T; earliestAt: number; latestAt: number; awaitParent: boolean; awaitChild: boolean; branchCount: number } {
  let tail = ordered[0]!
  let earliestAt = Infinity
  let latestAt = -Infinity
  let awaitParent = false
  let awaitChild = false
  let branchCount = 0

  for (const n of ordered) {
    const t = nodeTime(n, sortBy)
    if (t < earliestAt) earliestAt = t
    if (t > latestAt) latestAt = t
    if (n.lastAt >= tail.lastAt) tail = n
    const deg = degrees.get(n.id)
    if (isAwaitParent(n, deg)) awaitParent = true
    if (isAwaitChild(n, deg)) awaitChild = true
    if ((deg?.out ?? 0) >= 2) branchCount += 1
  }
  return { tail, earliestAt, latestAt, awaitParent, awaitChild, branchCount }
}

function buildGroup<T extends ChainNode>(
  compNodes: T[],
  compEdges: LineageEdge[],
  compLinks: LineageLink[],
  sortBy: 'createdAt' | 'lastAt',
  degrees: Map<string, LineageDegree>,
): ChainGroup<T> {
  const ordered = sortByCreatedAsc(compNodes)
  const head = ordered[0]!
  const stats = collectGroupStats(ordered, sortBy, degrees)
  return {
    id: head.id,
    nodes: ordered,
    edges: compEdges,
    manualLinks: compLinks,
    isChain: ordered.length >= 2,
    head,
    ...stats,
  }
}

interface DayAcc {
  startMs: number
  count: number
  chains: Set<string>
  bucketCounts: Map<string, number>
}

function touchDayEntry(byDay: Map<string, DayAcc>, ms: number): DayAcc {
  const key = dayKeyOf(ms)
  let entry = byDay.get(key)
  if (entry === undefined) {
    entry = { startMs: dayStartMs(ms), count: 0, chains: new Set(), bucketCounts: new Map() }
    byDay.set(key, entry)
  }
  return entry
}

function accumulateDays<T extends ChainNode>(
  nodes: readonly T[],
  chainOfNode: Map<string, string>,
  chainById: Map<string, ChainGroup<T>>,
  sortBy: 'createdAt' | 'lastAt',
): [string, DayAcc][] {
  const byDay = new Map<string, DayAcc>()
  for (const n of nodes) {
    const entry = touchDayEntry(byDay, nodeTime(n, sortBy))
    entry.count += 1
    entry.bucketCounts.set(n.bucket, (entry.bucketCounts.get(n.bucket) ?? 0) + 1)
    const cid = chainOfNode.get(n.id)
    if (cid !== undefined && chainById.get(cid)?.isChain === true) entry.chains.add(cid)
  }
  return [...byDay.entries()].sort((a, b) => a[1].startMs - b[1].startMs)
}

function sortedDayBuckets(counts: Map<string, number>): { bucket: string; count: number }[] {
  return [...counts.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([bucket, count]) => ({ bucket, count }))
}

function maxDayCount(entries: readonly [string, DayAcc][]): number {
  let maxCount = 0
  for (const [, v] of entries) if (v.count > maxCount) maxCount = v.count
  return maxCount
}

/** Aggregate daily session counts for the top heatmap scrubber. */
export function buildDayHeatmap<T extends ChainNode>(
  nodes: readonly T[],
  chainOfNode: Map<string, string>,
  chainById: Map<string, ChainGroup<T>>,
  sortBy: 'createdAt' | 'lastAt',
): DayBucket[] {
  const sorted = accumulateDays(nodes, chainOfNode, chainById, sortBy)
  const maxCount = maxDayCount(sorted)
  return sorted.map(([dateKey, v]) => ({
    dateKey,
    startMs: v.startMs,
    count: v.count,
    chainCount: v.chains.size,
    intensity: maxCount > 0 ? v.count / maxCount : 0,
    buckets: sortedDayBuckets(v.bucketCounts),
  }))
}

function compareFeedItems<T extends ChainNode>(a: ChainGroup<T>, b: ChainGroup<T>, newestFirst: boolean): number {
  const cmp = newestFirst ? b.latestAt - a.latestAt : a.earliestAt - b.earliestAt
  return cmp !== 0 ? cmp : (a.id < b.id ? -1 : 1)
}

/** Cluster sessions into connected components (chains vs standalone) and sort the mixed feed. */
export function buildChainFeed<T extends ChainNode>(
  nodes: readonly T[],
  edgesIn: readonly LineageEdge[],
  linksIn: readonly LineageLink[],
  sortBy: 'createdAt' | 'lastAt' = 'lastAt',
  newestFirst = true,
): ChainFeed<T> {
  const nodeIds = new Set(nodes.map((n) => n.id))
  const edges = filterValidEdges(edgesIn, nodeIds)
  const links = filterValidEdges(linksIn, nodeIds)
  const parent = buildUnionParent(nodes, edges, links)
  const degrees = lineageDegrees(edges, links)
  const groups = groupNodesByComponent(nodes, parent)
  const edgeByRoot = distributeEdges(edges, (id) => findRoot(parent, id))
  const linkByRoot = distributeEdges(links, (id) => findRoot(parent, id))

  const items: ChainGroup<T>[] = []
  const chainById = new Map<string, ChainGroup<T>>()
  const chainOfNode = new Map<string, string>()

  for (const [root, compNodes] of groups) {
    const group = buildGroup(compNodes, edgeByRoot.get(root) ?? [], linkByRoot.get(root) ?? [], sortBy, degrees)
    items.push(group)
    chainById.set(group.id, group)
    for (const n of compNodes) chainOfNode.set(n.id, group.id)
  }

  items.sort((a, b) => compareFeedItems(a, b, newestFirst))
  return {
    items,
    chainById,
    chainOfNode,
    heatmap: buildDayHeatmap(nodes, chainOfNode, chainById, sortBy),
  }
}
