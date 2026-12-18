/**
 * @columforge/session-timeline — client: right sidebar tab (session timeline).
 *
 * Hybrid two-mode architecture (Option C):
 * 1. Macro Mixed Timeline Feed: connected-component lineage chain cards + compact
 *    standalone session rows in a single variable-height virtualized scroll list.
 * 2. Micro Local Subgraph View (./micro-view): compact layered DAG (<=220px),
 *    breadcrumb return, honest Turn-to-Successor bidirectional bridge, live
 *    turnOutline subscription, and MarkdownText turn dialog with [Locate].
 *
 * All visible copy routes through the Client locale service (8 languages).
 * Scoped CSS ([data-st-root]) provides :focus-visible rings, >=24x24 hit targets,
 * and prefers-reduced-motion / prefers-reduced-transparency compliance.
 *
 * ⚠️ client must export const inject; slots.register requires a name field.
 */
import { buildChainFeed, dayKeyOf, type ChainGroup } from '../geometry/chains.js'
import { displayKind, lineageDegrees } from '../geometry/lineage.js'
import { computeSubgraphLayout } from '../geometry/subgraph.js'
import { bucketAccent, buildBucketColorMap, computeVirtualSlice, offsetOfIndex } from '../geometry/virtual.js'
import { DragOverlay, useDragLink } from './drag-link.js'
import { GravityPoolOverlay, type GravityOriginItem } from './gravity-pool.js'
import { NS, dictionaries, zh, type Translate } from './locales.js'
import { MicroView } from './micro-view.js'
import {
  ACCENT,
  API_BASE,
  BRANCH,
  bucketTail,
  ClockIcon,
  type Ctx,
  DIM,
  errorText,
  FETCH_TIMEOUT_MS,
  FIRST_NUDGE,
  fmt,
  fmtDate,
  GLOBAL_WORKSPACE,
  h,
  LAST_NUDGE,
  MANUAL,
  MONO,
  type MLink,
  type NEdge,
  P,
  postLinkAction,
  React,
  type ReactNode,
  type Snapshot,
  type SNode,
  type Workspace,
} from './shared.js'
import { installPanelStyles } from './styles.js'

const { useCallback, useEffect, useMemo, useRef, useState } = React

const POLL_MS = 8000
const BUILD_POLL_MS = 1000
const TAB_ID = '@columforge/session-timeline'
const TAB_KIND = 'session-timeline'

const CHAIN_ROW_H = 86
const SINGLE_ROW_H = 44
const ARCHIVED_BORDER = 'var(--dsw-alias-border-l1, rgba(148, 163, 184, 0.55))'
const BALL_PALETTE = [
  '#0a84ff', '#5e5ce6', '#bf5af2', '#ff375f', '#ff9f0a', '#30d158',
  '#40c8e0', '#66d4cf', '#ff6961', '#ffd60a', '#64d2ff', '#ac8e68',
] as const

function interpolate(template: string, params?: Record<string, unknown>): string {
  if (params === undefined) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match))
}

let T: Translate = (key, params) => interpolate(zh[key as keyof typeof zh] ?? key, params)

function notifyAll(listeners: Set<() => void>): void {
  for (const listener of [...listeners]) listener()
}

function subscribeTo(listeners: Set<() => void>, listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

const viewBucket: { value: string | null; listeners: Set<() => void> } = { value: null, listeners: new Set() }
function setViewBucket(value: string | null): void {
  if (viewBucket.value === value) return
  viewBucket.value = value
  notifyAll(viewBucket.listeners)
}
function subscribeViewBucket(listener: () => void): () => void {
  return subscribeTo(viewBucket.listeners, listener)
}

type ArchiveMode = 'all' | 'hide'
const archiveView: { value: ArchiveMode; listeners: Set<() => void> } = { value: 'all', listeners: new Set() }
function setArchiveView(value: ArchiveMode): void {
  if (archiveView.value === value) return
  archiveView.value = value
  notifyAll(archiveView.listeners)
}
function subscribeArchiveView(listener: () => void): () => void {
  return subscribeTo(archiveView.listeners, listener)
}

interface LaneViewState { collapsed: Set<string>; hidden: Set<string> }
const laneView: { value: LaneViewState; listeners: Set<() => void> } = {
  value: { collapsed: new Set(), hidden: new Set() },
  listeners: new Set(),
}
function subscribeLaneView(listener: () => void): () => void {
  return subscribeTo(laneView.listeners, listener)
}
function toggleLaneHidden(laneId: string): void {
  const next = new Set(laneView.value.hidden)
  if (next.has(laneId)) next.delete(laneId)
  else next.add(laneId)
  laneView.value = { ...laneView.value, hidden: next }
  notifyAll(laneView.listeners)
}
function setLanesHidden(ids: Set<string>): void {
  laneView.value = { ...laneView.value, hidden: ids }
  notifyAll(laneView.listeners)
}

/** Shared /list snapshot store: eliminates duplicate polling in TabTitle when PanelBody is active. */
const snapshotCache = new Map<string, Snapshot>()
const snapshotListeners = new Set<() => void>()
function setSharedSnapshot(key: string, snap: Snapshot): void {
  snapshotCache.set(key, snap)
  notifyAll(snapshotListeners)
}
function getSharedSnapshot(key: string): Snapshot | undefined {
  return snapshotCache.get(key)
}
function subscribeSnapshot(listener: () => void): () => void {
  return subscribeTo(snapshotListeners, listener)
}

function listUrl(workspace: string | undefined, sessionId: string | undefined): string {
  const q = new URLSearchParams()
  if (workspace !== undefined) q.set('workspace', workspace)
  else if (sessionId !== undefined) q.set('session', sessionId)
  const s = q.toString()
  return API_BASE + '/list' + (s === '' ? '' : '?' + s)
}

function fetchWorkspaces(): Promise<Workspace[] | null> {
  const ctrl = new AbortController()
  const tid = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS)
  return fetch(API_BASE + '/workspaces', { signal: ctrl.signal })
    .then((r) => r.json() as Promise<{ ok?: boolean; workspaces?: Workspace[] }>)
    .then((d) => (d?.ok === true ? (d.workspaces ?? []) : null))
    .catch(() => null)
    .finally(() => clearTimeout(tid))
}

function useSnapshot(t: Translate, workspace: string | undefined, sessionId: string | undefined): [Snapshot | undefined, () => void] {
  const [snap, setSnap] = useState<Snapshot | undefined>(undefined)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pollRef = useRef<() => void>(() => {})

  useEffect(() => {
    let alive = true
    const request = async (): Promise<Snapshot | null> => {
      if (workspace === undefined && sessionId === undefined) return { ok: false, code: 'noSession' }
      const ctrl = new AbortController()
      const tid = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS)
      try {
        const r = await fetch(listUrl(workspace, sessionId), { signal: ctrl.signal })
        return (await r.json()) as Snapshot
      } catch {
        return null
      } finally {
        clearTimeout(tid)
      }
    }
    const poll = async (): Promise<void> => {
      const data = await request()
      if (!alive) return
      if (data !== null) {
        setSnap(data)
        setSharedSnapshot(listUrl(workspace, sessionId), data)
      }
      if (document.hidden) return
      if (timer.current !== null) clearTimeout(timer.current)
      const delay = data?.partial === true ? BUILD_POLL_MS : POLL_MS
      timer.current = setTimeout(() => { timer.current = null; void poll() }, delay)
    }
    pollRef.current = () => { void poll() }
    const onVis = (): void => { if (!document.hidden) void poll() }
    document.addEventListener('visibilitychange', onVis)
    void poll()
    return () => {
      alive = false
      if (timer.current !== null) clearTimeout(timer.current)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [t, workspace, sessionId])
  return [snap, () => pollRef.current()]
}

class PanelBoundary extends React.Component<{ children?: ReactNode }, { error: Error | null }> {
  constructor(props: { children?: ReactNode }) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error }
  }

  render(): ReactNode {
    if (this.state.error !== null) {
      return h('div', { style: { color: 'var(--dsw-alias-state-error-primary)', fontSize: 12.5, padding: 12 } },
        T('state.renderFailed', { message: String(this.state.error.message ?? this.state.error) }))
    }
    return this.props.children
  }
}

/** Compact inline SVG preview mirroring the real layered DAG topology & edge kinds (up to 8 nodes). */
function miniChainSvg(group: ChainGroup<SNode>): ReactNode {
  const mini = computeSubgraphLayout(group.nodes, group.edges, group.manualLinks, group.head.id, 8)
  const degree = lineageDegrees(group.edges, group.manualLinks)
  const byId = new Map(group.nodes.map((n) => [n.id, n]))
  const forkChild = (id: string): boolean => byId.get(id)?.forkMarkerSeq != null

  const colCounts = new Map<number, number>()
  let maxLayer = 0
  for (const box of mini.boxById.values()) {
    if (box.layer > maxLayer) maxLayer = box.layer
    colCounts.set(box.layer, (colCounts.get(box.layer) ?? 0) + 1)
  }

  const H = 24
  const PAD_X = 7
  const STEP_X = 20
  const posOf = new Map<string, { x: number; y: number }>()
  for (const box of mini.boxById.values()) {
    const count = colCounts.get(box.layer) ?? 1
    const y = count <= 1 ? H / 2 : 5 + (box.row / (count - 1)) * (H - 10)
    posOf.set(box.id, { x: PAD_X + box.layer * STEP_X, y })
  }

  const curve = (a: { x: number; y: number }, b: { x: number; y: number }): string => {
    const mx = (a.x + b.x) / 2
    return `M ${a.x} ${a.y} C ${mx} ${a.y}, ${mx} ${b.y}, ${b.x} ${b.y}`
  }

  const w = Math.max(44, PAD_X * 2 + maxLayer * STEP_X + (mini.windowed ? 12 : 0))
  return h('svg', { width: w, height: H, style: { flex: '0 0 auto', display: 'block' } },
    ...mini.edges.map((e, i) => {
      const a = posOf.get(e.from)
      const b = posOf.get(e.to)
      if (a === undefined || b === undefined) return null
      const color = displayKind(e, degree, forkChild) === 'branch' ? BRANCH : ACCENT
      return h('path', {
        key: 'me-' + String(i),
        d: curve(a, b),
        fill: 'none',
        stroke: color,
        strokeWidth: 1.5,
        opacity: 0.85,
      })
    }),
    ...mini.manualLinks.map((l, i) => {
      const a = posOf.get(l.from)
      const b = posOf.get(l.to)
      if (a === undefined || b === undefined) return null
      return h('path', {
        key: 'mm-' + String(i),
        d: curve(a, b),
        fill: 'none',
        stroke: MANUAL,
        strokeWidth: 1.5,
        strokeDasharray: '3 2',
        opacity: 0.9,
      })
    }),
    ...mini.nodes.map((n) => {
      const p = posOf.get(n.id)
      if (p === undefined) return null
      return h('circle', {
        key: n.id,
        cx: p.x,
        cy: p.y,
        r: 3,
        fill: n.handoffUsed || n.seeded ? LAST_NUDGE : ACCENT,
      })
    }),
    mini.windowed
      ? h('text', { x: w - 10, y: H / 2 + 3, fontSize: 10, fill: DIM, fontFamily: MONO }, '…')
      : null,
  )
}

function PanelBody(props: { sessionId?: string; openSession: (id: string) => void; t?: Translate; ctx?: Ctx }): ReactNode {
  const { sessionId, openSession, ctx } = props
  const t: Translate = props.t ?? T
  const [workspaces, setWorkspaces] = useState<Workspace[] | null>(null)
  const [workspace, setWorkspace] = useState<string | undefined>(undefined)
  const [snap, refresh] = useSnapshot(t, workspace, sessionId)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  /* Macro ⇄ Micro mode state + scroll/focus restoration */
  const [activeChainId, setActiveChainId] = useState<string | null>(null)
  const [activeFocusId, setActiveFocusId] = useState<string | undefined>(undefined)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const feedViewportRef = useRef<HTMLDivElement | null>(null)
  const savedScrollTopRef = useRef(0)
  const lastFeedIdRef = useRef<string | null>(null)
  const pendingRestoreRef = useRef(false)
  const [scrollTop, setScrollTop] = useState(0)
  const scrollRafRef = useRef<number | null>(null)
  const lastScrollTopRef = useRef(0)
  const [viewportH, setViewportH] = useState(420)
  const [hoverDay, setHoverDay] = useState<string | null>(null)
  const [poolState, setPoolState] = useState<{
    items: GravityOriginItem[]
    width: number
    height: number
    rewinding: boolean
  } | null>(null)

  useEffect(() => {
    void fetchWorkspaces().then((ws) => { if (ws !== null) setWorkspaces(ws) })
  }, [])

  useEffect(() => {
    setViewBucket(workspace ?? null)
    return () => setViewBucket(null)
  }, [workspace])

  const sessionBucketRef = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (workspace === undefined && snap?.bucket !== undefined) sessionBucketRef.current = snap.bucket
  }, [workspace, snap])

  const [archiveMode, setArchiveModeState] = useState<ArchiveMode>(archiveView.value)
  const setArchiveMode = (mode: ArchiveMode): void => {
    setArchiveModeState(mode)
    setArchiveView(mode)
  }
  const [laneV, setLaneVState] = useState(laneView.value)
  useEffect(() => subscribeLaneView(() => setLaneVState(laneView.value)), [])
  const [pickerOpen, setPickerOpen] = useState(false)
  const [sortBy, setSortBy] = useState<'createdAt' | 'lastAt'>('lastAt')
  const [newestFirst, setNewestFirst] = useState(true)

  const isGlobal = workspace === GLOBAL_WORKSPACE
  const edges: NEdge[] = snap?.edges ?? []
  const manualLinks: MLink[] = snap?.manualLinks ?? []

  const visibleNodes = useMemo(() => {
    const all = snap?.sessions ?? []
    return all.filter((n) => !(archiveMode === 'hide' && n.archived === true) && !(isGlobal && laneV.hidden.has(n.bucket)))
  }, [snap, archiveMode, isGlobal, laneV])

  const bucketColorMap = useMemo(() => {
    const allBuckets = [
      ...(workspaces ?? []).map((w) => w.bucket),
      ...(snap?.sessions ?? []).map((n) => n.bucket),
    ]
    return buildBucketColorMap(allBuckets)
  }, [workspaces, snap?.sessions])

  const colorOfBucket = useCallback(
    (bucket: string): string => bucketColorMap.get(bucket) ?? bucketAccent(bucket),
    [bucketColorMap],
  )

  useEffect(() => {
    setPoolState(null)
  }, [workspace, activeChainId])

  const feed = useMemo(
    () => buildChainFeed(visibleNodes, edges, manualLinks, sortBy, newestFirst),
    [visibleNodes, edges, manualLinks, sortBy, newestFirst],
  )

  const heights = useMemo(
    () => feed.items.map((g) => (g.isChain ? CHAIN_ROW_H : SINGLE_ROW_H)),
    [feed.items],
  )
  const overscanPx = Math.max(960, Math.round(viewportH * 1.4))
  const slice = useMemo(
    () => computeVirtualSlice(heights, scrollTop, viewportH, overscanPx),
    [heights, scrollTop, viewportH, overscanPx],
  )
  const miniSvgCache = useMemo(() => new Map<string, ReactNode>(), [feed])
  const getMiniSvg = useCallback((group: ChainGroup<SNode>): ReactNode => {
    let svg = miniSvgCache.get(group.id)
    if (svg === undefined) {
      svg = miniChainSvg(group)
      miniSvgCache.set(group.id, svg)
    }
    return svg
  }, [miniSvgCache])
  const onFeedScroll = useCallback((ev: React.UIEvent<HTMLDivElement>): void => {
    const nextTop = ev.currentTarget.scrollTop
    lastScrollTopRef.current = nextTop
    if (scrollRafRef.current !== null) return
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null
      setScrollTop((prev) => (Math.abs(prev - lastScrollTopRef.current) >= 32 || lastScrollTopRef.current === 0
        ? lastScrollTopRef.current
        : prev))
    })
  }, [])
  useEffect(() => () => {
    if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current)
  }, [])

  /* Track Macro viewport height via ResizeObserver */
  useEffect(() => {
    const el = feedViewportRef.current
    if (el === null || activeChainId !== null) return
    setViewportH(el.clientHeight || 420)
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setViewportH(el.clientHeight || 420))
    ro.observe(el)
    return () => ro.disconnect()
  }, [activeChainId, snap?.ok])

  /* Restore exact scrollTop + DOM focus when returning from Micro to Macro */
  useEffect(() => {
    if (activeChainId !== null || !pendingRestoreRef.current) return
    pendingRestoreRef.current = false
    const targetScroll = savedScrollTopRef.current
    const targetId = lastFeedIdRef.current
    requestAnimationFrame(() => {
      if (feedViewportRef.current !== null) feedViewportRef.current.scrollTop = targetScroll
      if (targetId !== null && rootRef.current !== null) {
        const items = Array.from(rootRef.current.querySelectorAll('[data-feed-id]')) as HTMLElement[]
        const match = items.find((el) => el.dataset.feedId === targetId)
        match?.focus({ preventScroll: true })
      }
    })
  }, [activeChainId])

  const enterMicro = useCallback((group: ChainGroup<SNode>): void => {
    savedScrollTopRef.current = feedViewportRef.current?.scrollTop ?? 0
    lastFeedIdRef.current = group.id
    const focus = sessionId !== undefined && group.nodes.some((n) => n.id === sessionId)
      ? sessionId
      : group.tail.id
    setActiveFocusId(focus)
    setActiveChainId(group.id)
  }, [sessionId])

  const returnToMacro = useCallback((): void => {
    pendingRestoreRef.current = true
    setActiveChainId(null)
  }, [])

  const scrollToDay = useCallback((dateKey: string): void => {
    const idx = feed.items.findIndex((g) =>
      g.nodes.some((n) => dayKeyOf(sortBy === 'createdAt' ? n.createdAt : n.lastAt) === dateKey),
    )
    if (idx < 0 || feedViewportRef.current === null) return
    const y = offsetOfIndex(heights, idx)
    feedViewportRef.current.scrollTop = y
    setScrollTop(y)
  }, [feed.items, heights, sortBy])

  const nodesById = useMemo(() => new Map(visibleNodes.map((n) => [n.id, n])), [visibleNodes])

  const act = useCallback(async (action: 'link' | 'unlink', from: string, to: string): Promise<void> => {
    setBusy(true)
    setMsg(null)
    const payload: Record<string, unknown> = { from, to }
    if (workspace !== undefined) payload.workspace = workspace
    else if (sessionId !== undefined) payload.session = sessionId
    const r = await postLinkAction(action, payload)
    setBusy(false)
    if (r === null) { setMsg(t('error.requestFailed')); return }
    if (r.ok !== true) { setMsg(errorText(t, r)); return }
    setMsg(action === 'link'
      ? (r.duplicate === true ? t('msg.linkDuplicate') : t('msg.linked'))
      : t('msg.unlinked'))
    refresh()
  }, [workspace, sessionId, t, refresh])

  const dragLink = useDragLink({
    disabled: busy || poolState !== null,
    onLink: (from, to) => { void act('link', from, to) },
  })

  const toggleGravityPool = useCallback((): void => {
    if (poolState !== null) {
      if (!poolState.rewinding) setPoolState({ ...poolState, rewinding: true })
      return
    }
    const vp = feedViewportRef.current
    if (vp === null) return
    const vpRect = vp.getBoundingClientRect()
    if (vpRect.width < 20 || vpRect.height < 20) return
    const domRects = new Map<string, { x: number; y: number; w: number; h: number }>()
    for (const el of Array.from(vp.querySelectorAll('[data-feed-id]')) as HTMLElement[]) {
      const fid = el.dataset.feedId
      if (fid === undefined) continue
      const r = el.getBoundingClientRect()
      if (r.bottom < vpRect.top || r.top > vpRect.bottom) continue
      domRects.set(fid, { x: r.left - vpRect.left, y: r.top - vpRect.top, w: r.width, h: r.height })
    }
    const originItems: GravityOriginItem[] = []
    for (let gi = 0; gi < feed.items.length; gi += 1) {
      const group = feed.items[gi]!
      const rect = domRects.get(group.id)
      const onScreen = rect !== undefined
      const offscreenDir: 'none' | 'above' | 'below' = onScreen
        ? 'none'
        : (offsetOfIndex(heights, gi) < vp.scrollTop ? 'above' : 'below')
      const x = rect?.x ?? 0
      const y = rect?.y ?? 0
      const w = rect?.w ?? Math.max(120, vpRect.width - 16)
      const hVal = rect?.h ?? (group.isChain ? 78 : 38)
      if (group.isChain) {
        const baseIdx = originItems.length
        group.nodes.forEach((node, idx) => {
          originItems.push({
            id: node.id,
            chainId: group.id,
            memberIndex: idx,
            memberTotal: group.nodes.length,
            title: node.title ?? t('node.untitled'),
            color: isGlobal ? colorOfBucket(node.bucket) : BALL_PALETTE[(baseIdx + idx) % BALL_PALETTE.length]!,
            archived: node.archived === true,
            onScreen,
            offscreenDir,
            x,
            y,
            w,
            h: hVal,
          })
        })
      } else {
        const n = group.head
        originItems.push({
          id: n.id,
          chainId: null,
          memberIndex: 0,
          memberTotal: 1,
          title: n.title ?? t('node.untitled'),
          color: isGlobal ? colorOfBucket(n.bucket) : BALL_PALETTE[originItems.length % BALL_PALETTE.length]!,
          archived: n.archived === true,
          onScreen,
          offscreenDir,
          x,
          y,
          w,
          h: hVal,
        })
      }
    }
    if (originItems.length === 0) return
    setPoolState({ items: originItems, width: vpRect.width, height: vpRect.height, rewinding: false })
  }, [poolState, feed.items, heights, isGlobal, colorOfBucket, t])

  /* Panel-scoped keyboard navigation (never hijacks global window shortcuts) */
  const onPanelKeyDown = (ev: React.KeyboardEvent<HTMLDivElement>): void => {
    const target = ev.target as HTMLElement | null
    if (target !== null) {
      const tag = target.tagName
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || target.isContentEditable) return
    }
    if (activeChainId !== null) {
      if (ev.key === 'Escape') {
        ev.preventDefault()
        returnToMacro()
      }
      return
    }
    if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp' && ev.key !== 'Enter') return
    const items = Array.from(feedViewportRef.current?.querySelectorAll('[data-feed-id]') ?? []) as HTMLElement[]
    if (items.length === 0) return
    const activeEl = document.activeElement as HTMLElement | null
    const curIdx = activeEl !== null ? items.indexOf(activeEl) : -1
    if (ev.key === 'Enter' && curIdx >= 0) {
      const fid = items[curIdx]!.dataset.feedId
      const g = fid !== undefined ? feed.chainById.get(fid) : undefined
      if (g !== undefined) { ev.preventDefault(); enterMicro(g) }
      return
    }
    ev.preventDefault()
    const nextIdx = ev.key === 'ArrowDown'
      ? Math.min(items.length - 1, curIdx + 1)
      : Math.max(0, curIdx <= 0 ? 0 : curIdx - 1)
    items[nextIdx]?.focus()
  }

  const wsLabel = (w: Workspace): string =>
    bucketTail(w.bucket, workspaces) + t('fmt.count', { count: w.sessions })

  const activeGroup = activeChainId !== null ? feed.chainById.get(activeChainId) : undefined

  if (snap === undefined) {
    return h('div', { 'data-st-root': '', style: { color: DIM, fontSize: 12.5, padding: 12 } }, t('state.loading'))
  }
  if (snap.ok !== true) {
    return h('div', { 'data-st-root': '', style: { color: DIM, fontSize: 12.5, padding: 12 } }, errorText(t, snap))
  }

  return h('div', {
    ref: rootRef,
    'data-st-root': '',
    onKeyDown: onPanelKeyDown,
    style: {
      height: '100%', overflow: 'hidden', boxSizing: 'border-box',
      padding: '8px 12px 12px', display: 'flex', flexDirection: 'column', gap: 8,
    },
  },
    /* Header controls */
    h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: DIM, flexWrap: 'wrap' } },
      h('select', {
        value: workspace ?? '',
        title: t('header.workspaceTitle'),
        style: {
          fontSize: 12, maxWidth: 150, padding: '2px 4px', borderRadius: 6,
          border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.35))',
          background: 'var(--dsw-alias-bg-layer-2, transparent)', color: 'inherit',
        },
        onChange: (ev: React.ChangeEvent<HTMLSelectElement>): void => {
          setActiveChainId(null)
          setWorkspace(ev.target.value === '' ? undefined : ev.target.value)
        },
      },
        h('option', { value: '' }, sessionBucketRef.current !== undefined ? bucketTail(sessionBucketRef.current, workspaces) : t('header.workspaceCurrent')),
        h('option', { value: GLOBAL_WORKSPACE }, t('header.workspaceAll')),
        ...(workspaces ?? [])
          .filter((w) => w.bucket !== sessionBucketRef.current && w.bucket !== GLOBAL_WORKSPACE)
          .map((w) => h('option', { key: w.bucket, value: w.bucket, title: w.cwd ?? w.bucket }, wsLabel(w))),
      ),
      h('select', {
        value: newestFirst ? 'newOld' : 'oldNew',
        title: t('header.orderTitle'),
        style: {
          fontSize: 12, padding: '2px 4px', borderRadius: 6,
          border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.35))',
          background: 'var(--dsw-alias-bg-layer-2, transparent)', color: 'inherit',
        },
        onChange: (ev: React.ChangeEvent<HTMLSelectElement>): void => {
          setNewestFirst(ev.target.value === 'newOld')
        },
      },
        h('option', { value: 'oldNew' }, t('header.orderOldNew')),
        h('option', { value: 'newOld' }, t('header.orderNewOld')),
      ),
      h('select', {
        value: sortBy,
        title: t('header.sortTitle'),
        style: {
          fontSize: 12, padding: '2px 4px', borderRadius: 6,
          border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.35))',
          background: 'var(--dsw-alias-bg-layer-2, transparent)', color: 'inherit',
        },
        onChange: (ev: React.ChangeEvent<HTMLSelectElement>): void => {
          setSortBy(ev.target.value === 'lastAt' ? 'lastAt' : 'createdAt')
        },
      },
        h('option', { value: 'createdAt' }, t('header.sortCreated')),
        h('option', { value: 'lastAt' }, t('header.sortLast')),
      ),
      h('select', {
        value: archiveMode,
        title: t('header.archiveTitle'),
        style: {
          fontSize: 12, padding: '2px 4px', borderRadius: 6,
          border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.35))',
          background: 'var(--dsw-alias-bg-layer-2, transparent)', color: 'inherit',
        },
        onChange: (ev: React.ChangeEvent<HTMLSelectElement>): void => {
          setArchiveMode(ev.target.value === 'hide' ? 'hide' : 'all')
        },
      },
        h('option', { value: 'all' }, t('header.archiveShowAll')),
        h('option', { value: 'hide' }, t('header.archiveHide')),
      ),
      isGlobal ? h('span', { style: { position: 'relative' } },
        h(P.Button, {
          className: 'st-hit-target',
          variant: 'ghost', size: 'sm',
          onClick: (): void => setPickerOpen((o) => !o),
        }, t('header.laneFilter') + (laneV.hidden.size > 0
          ? ' ' + String(Math.max(0, (workspaces?.length ?? 0) - laneV.hidden.size)) + '/' + String(workspaces?.length ?? 0)
          : '')),
        pickerOpen ? h('div', {
          className: 'st-elevated-surface',
          style: {
            position: 'absolute', top: '100%', right: 0, zIndex: 80,
            minWidth: 230, maxHeight: 280, overflowY: 'auto',
            background: 'var(--st-surface-elevated)',
            border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.35))',
            borderRadius: 8, padding: '6px 8px', boxShadow: '0 4px 16px rgba(0,0,0,0.35)',
          },
        },
          ...(workspaces ?? []).map((w) => h('label', {
            key: w.bucket,
            style: { display: 'flex', alignItems: 'center', gap: 6, padding: '3px 4px', cursor: 'pointer', fontSize: 12 },
          },
            h('input', {
              type: 'checkbox',
              checked: !laneV.hidden.has(w.bucket),
              onChange: (): void => toggleLaneHidden(w.bucket),
            }),
            h('span', {
              style: {
                width: 8,
                height: 8,
                borderRadius: '50%',
                flex: '0 0 auto',
                background: colorOfBucket(w.bucket),
              },
            }),
            h('span', null, bucketTail(w.bucket, workspaces)),
            h('span', { style: { color: DIM, fontFamily: MONO, marginLeft: 'auto' } }, String(w.sessions)),
          )),
          h('div', {
            style: { display: 'flex', gap: 4, borderTop: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.25))', paddingTop: 6, marginTop: 4 },
          },
            h(P.Button, { variant: 'ghost', size: 'sm', onClick: (): void => setLanesHidden(new Set()) }, t('header.laneAll')),
            h(P.Button, { variant: 'ghost', size: 'sm', onClick: (): void => setLanesHidden(new Set((workspaces ?? []).map((w) => w.bucket))) }, t('header.laneNone')),
            h(P.Button, {
              variant: 'ghost', size: 'sm',
              onClick: (): void => setLanesHidden(new Set((workspaces ?? []).filter((w) => w.bucket !== sessionBucketRef.current).map((w) => w.bucket))),
            }, t('header.laneOnlyCurrent')),
          ),
        ) : null,
      ) : null,
      (snap.unreadable ?? 0) > 0
        ? h('span', { style: { color: MANUAL, fontSize: 11.5 } }, t('stats.unreadable', { count: snap.unreadable ?? 0 }))
        : null,
      snap.partial === true
        ? h('span', { style: { color: DIM, fontSize: 11.5 } }, t('stats.building', { done: snap.build?.done ?? 0, total: snap.build?.total ?? 0 }))
        : null,
      msg !== null ? h('span', { style: { color: MANUAL, fontSize: 11.5 } }, msg) : null,
      h('span', { style: { marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6 } },
        activeGroup === undefined && feed.items.length > 0
          ? h('button', {
              type: 'button',
              className: 'st-rainbow-btn st-hit-target',
              'data-active': poolState !== null ? 'true' : 'false',
              title: poolState !== null ? t('toy.gravityPoolRestore') : t('toy.gravityPool'),
              onClick: toggleGravityPool,
            }, poolState !== null ? t('toy.gravityPoolRestore') : t('toy.gravityPool'))
          : null,
        h(P.Button, {
          className: 'st-hit-target',
          variant: 'ghost', size: 'sm', disabled: busy,
          onClick: (): void => {
            setPoolState(null)
            refresh()
            void fetchWorkspaces().then((ws) => { if (ws !== null) setWorkspaces(ws) })
          },
        }, t('header.refresh'))),
    ),

    /* Main content: Micro Subgraph View OR (Heatmap Scrubber + Virtualized Macro Mixed Feed) */
    activeGroup !== undefined
      ? h(MicroView, {
          group: activeGroup,
          initialFocusId: activeFocusId ?? activeGroup.head.id,
          sessionId,
          workspace,
          busy,
          t,
          ctx,
          openSession,
          onLink: (from, to) => { void act('link', from, to) },
          onUnlink: (from, to) => { void act('unlink', from, to) },
          onBack: returnToMacro,
        })
      : h('div', { style: { flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column', gap: 6 } },
          feed.heatmap.length > 0
            ? h('div', {
                style: {
                  flex: '0 0 auto',
                  height: 24,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '0 6px',
                  borderRadius: 6,
                  background: 'var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,0.05))',
                },
              },
                h('div', {
                  style: {
                    flex: '1 1 auto',
                    height: 18,
                    display: 'flex',
                    alignItems: 'flex-end',
                    gap: 2,
                    overflowX: 'auto',
                  },
                },
                  ...feed.heatmap.map((b) => h('button', {
                    key: b.dateKey,
                    type: 'button',
                    title: t('heatmap.dayTitle', { date: b.dateKey, count: b.count }),
                    onClick: (): void => scrollToDay(b.dateKey),
                    onMouseEnter: (): void => setHoverDay(b.dateKey),
                    onMouseLeave: (): void => setHoverDay((cur) => (cur === b.dateKey ? null : cur)),
                    style: {
                      flex: '1 1 0',
                      minWidth: 4,
                      maxWidth: 14,
                      height: Math.max(4, Math.round(b.intensity * 16)),
                      border: 'none',
                      padding: 0,
                      borderRadius: 2,
                      overflow: 'hidden',
                      display: 'flex',
                      flexDirection: 'column',
                      cursor: 'pointer',
                      background: isGlobal ? 'transparent' : ACCENT,
                      opacity: hoverDay === b.dateKey ? 1 : (isGlobal ? 0.85 : 0.25 + b.intensity * 0.7),
                    },
                  },
                    ...(isGlobal
                      ? b.buckets.map((seg) => h('span', {
                          key: seg.bucket,
                          style: {
                            flex: seg.count,
                            width: '100%',
                            background: colorOfBucket(seg.bucket),
                          },
                        }))
                      : []),
                  )),
                ),
                h('span', {
                  style: {
                    flex: '0 0 auto',
                    fontSize: 10.5,
                    fontFamily: MONO,
                    fontVariantNumeric: 'tabular-nums',
                    color: DIM,
                  },
                }, hoverDay ?? (feed.items[slice.start] !== undefined
                  ? dayKeyOf(newestFirst ? feed.items[slice.start]!.latestAt : feed.items[slice.start]!.earliestAt)
                  : feed.heatmap[feed.heatmap.length - 1]!.dateKey)),
              )
            : null,
          h('div', {
            style: { flex: '1 1 auto', minHeight: 0, position: 'relative', display: 'flex', flexDirection: 'column' },
          },
          h('div', {
            ref: feedViewportRef,
            onScroll: onFeedScroll,
            style: {
              flex: '1 1 auto',
              minHeight: 0,
              overflowY: poolState !== null ? 'hidden' : 'auto',
              overflowAnchor: 'none',
              paddingRight: 8,
              userSelect: dragLink.draggingId !== null ? 'none' : undefined,
              visibility: poolState !== null ? 'hidden' : 'visible',
            },
          },
          feed.items.length === 0
            ? h('div', { style: { color: DIM, fontSize: 12.5, padding: 16, textAlign: 'center' } }, t('feed.empty'))
            : h('div', { style: { position: 'relative' } },
                slice.topPad > 0 ? h('div', { style: { height: slice.topPad } }) : null,
                ...feed.items.slice(slice.start, slice.end).map((group) => {
                  const hasActive = sessionId !== undefined && group.nodes.some((n) => n.id === sessionId)
                  const accentBar = isGlobal ? '3px solid ' + colorOfBucket(group.head.bucket) : undefined
                  const displayMs = newestFirst ? group.latestAt : group.earliestAt

                  if (group.isChain) {
                    const isExpanded = dragLink.expandedChainId === group.id
                    const isDraggingSource = dragLink.draggingId === group.tail.id
                    const allArchived = group.nodes.every((n) => n.archived === true)
                    const hasScheduled = group.nodes.some((n) => n.scheduled === true)
                    const borderColor = isExpanded
                      ? MANUAL
                      : hasActive
                        ? ACCENT
                        : allArchived
                          ? ARCHIVED_BORDER
                          : group.awaitParent
                            ? FIRST_NUDGE
                            : group.awaitChild
                              ? LAST_NUDGE
                              : 'var(--dsw-alias-border-l2, rgba(128,128,128,0.28))'
                    const lineStyle = (hasActive || isExpanded || allArchived ? '1.5px ' : '1px ')
                      + (allArchived ? 'dashed ' : 'solid ')
                      + borderColor
                    return h('div', {
                      key: group.id,
                      'data-feed-id': group.id,
                      'data-drop-chain-id': group.id,
                      className: 'st-feed-item',
                      role: 'button',
                      tabIndex: 0,
                      onPointerDown: (ev: React.PointerEvent<HTMLDivElement>): void => dragLink.startDrag(ev, group.tail),
                      onClick: (): void => {
                        if (dragLink.consumeSuppressClick()) return
                        enterMicro(group)
                      },
                      style: {
                        height: isExpanded ? 'auto' : 78,
                        minHeight: 78,
                        marginBottom: 8,
                        boxSizing: 'border-box',
                        padding: '8px 10px',
                        borderRadius: 8,
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: isExpanded ? 6 : 0,
                        opacity: isDraggingSource ? 0.35 : (allArchived ? 0.82 : 1),
                        border: lineStyle,
                        borderLeft: accentBar ?? lineStyle,
                        background: hasActive ? 'var(--dsw-alias-interactive-bg-hover, rgba(59,130,246,0.08))' : 'var(--st-surface-elevated)',
                      },
                    },
                      h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 } },
                        hasScheduled ? ClockIcon({ title: t('node.scheduled') }) : null,
                        h('span', {
                          style: {
                            fontSize: 12.5, fontWeight: 600, flex: 1, minWidth: 0,
                            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                          },
                        }, (hasActive ? '● ' : '') + (group.head.title ?? t('node.untitled'))),
                        h(P.Tag, { tone: 'neutral' }, t('feed.chainCount', { count: group.nodes.length })),
                        group.branchCount > 0
                          ? h('span', { style: { fontSize: 11, color: BRANCH, fontFamily: MONO } }, '⑂ ' + t('feed.branchCount', { count: group.branchCount }))
                          : null,
                      ),
                      isExpanded
                        ? h('div', {
                            style: {
                              display: 'flex',
                              flexWrap: 'wrap',
                              gap: 6,
                              paddingTop: 4,
                            },
                          },
                            ...group.nodes.map((node) => {
                              const isTarget = dragLink.hoverTargetId === node.id
                              return h('div', {
                                key: node.id,
                                'data-drop-session-id': node.id,
                                className: isTarget ? 'st-drop-active' : undefined,
                                style: {
                                  flex: '1 1 130px',
                                  minWidth: 110,
                                  maxWidth: '100%',
                                  padding: '5px 8px',
                                  borderRadius: 6,
                                  boxSizing: 'border-box',
                                  border: node.archived === true
                                    ? '1.5px dashed ' + ARCHIVED_BORDER
                                    : '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.32))',
                                  background: 'var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,0.08))',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 2,
                                },
                              },
                                h('span', {
                                  style: {
                                    fontSize: 11.5,
                                    fontWeight: 500,
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                  },
                                }, node.title ?? t('node.untitled')),
                                h('span', {
                                  style: { fontSize: 10, fontFamily: MONO, color: DIM },
                                }, fmtDate(node.createdAt)),
                              )
                            }),
                          )
                        : h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
                            getMiniSvg(group),
                            h('span', { style: { fontSize: 11, fontFamily: MONO, color: DIM, fontVariantNumeric: 'tabular-nums' } },
                              fmtDate(displayMs)),
                          ),
                    )
                  }

                  const n = group.head
                  const isTarget = dragLink.hoverTargetId === n.id
                  const isDraggingSource = dragLink.draggingId === n.id
                  const isArch = n.archived === true
                  const borderColor = hasActive
                    ? ACCENT
                    : isArch
                      ? ARCHIVED_BORDER
                      : 'var(--dsw-alias-border-l2, rgba(128,128,128,0.22))'
                  const rowBorder = (hasActive || isArch ? '1.5px ' : '1px ') + (isArch ? 'dashed ' : 'solid ') + borderColor
                  return h('div', {
                    key: group.id,
                    'data-feed-id': group.id,
                    'data-drop-session-id': n.id,
                    className: 'st-feed-item' + (isTarget ? ' st-drop-active' : ''),
                    role: 'button',
                    tabIndex: 0,
                    title: t('node.hint'),
                    onPointerDown: (ev: React.PointerEvent<HTMLDivElement>): void => dragLink.startDrag(ev, n),
                    onClick: (): void => {
                      if (dragLink.consumeSuppressClick()) return
                      enterMicro(group)
                    },
                    onDoubleClick: (): void => openSession(n.id),
                    style: {
                      height: 38,
                      marginBottom: 6,
                      boxSizing: 'border-box',
                      padding: '0 10px',
                      borderRadius: 7,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      opacity: isDraggingSource ? 0.35 : (isArch ? 0.82 : 1),
                      border: rowBorder,
                      borderLeft: accentBar ?? rowBorder,
                      background: hasActive ? 'var(--dsw-alias-interactive-bg-hover, rgba(59,130,246,0.08))' : 'transparent',
                    },
                  },
                    n.scheduled === true ? ClockIcon({ title: t('node.scheduled') }) : null,
                    h('span', {
                      style: {
                        fontSize: 12, fontWeight: hasActive ? 600 : 400, flex: 1, minWidth: 0,
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      },
                    }, (hasActive ? '● ' : '') + (n.title ?? t('node.untitled'))),
                    (n.handoffUsed || (n.seeded && n.forkMarkerSeq == null))
                      ? h(P.Tag, { tone: 'info' }, 'handoff')
                      : n.forkMarkerSeq != null
                        ? h(P.Tag, { tone: 'neutral' }, 'fork')
                        : null,
                    h('span', { style: { fontSize: 11, fontFamily: MONO, color: DIM, fontVariantNumeric: 'tabular-nums', flex: '0 0 auto' } },
                      fmt(sortBy === 'createdAt' ? n.createdAt : n.lastAt)),
                  )
                }),
                slice.bottomPad > 0 ? h('div', { style: { height: slice.bottomPad } }) : null,
              ),
          ),
          poolState !== null
            ? h(GravityPoolOverlay, {
                items: poolState.items,
                width: poolState.width,
                height: poolState.height,
                rewinding: poolState.rewinding,
                onRewindComplete: (): void => setPoolState(null),
              })
            : null,
          ),
          h(DragOverlay, { drag: dragLink.activeDrag, snapBack: dragLink.snapBack, nodesById, t }),
        ),
  )
}

function TabTitle(props: { sessionId?: string; t?: Translate }): unknown {
  const { sessionId } = props
  const t: Translate = props.t ?? T
  const [bucket, setBucket] = useState<string | null>(viewBucket.value)
  useEffect(() => subscribeViewBucket(() => setBucket(viewBucket.value)), [])
  const [archMode, setArchMode] = useState<ArchiveMode>(archiveView.value)
  useEffect(() => subscribeArchiveView(() => setArchMode(archiveView.value)), [])
  const [laneV, setLaneVState] = useState(laneView.value)
  useEffect(() => subscribeLaneView(() => setLaneVState(laneView.value)), [])
  const [, setStoreRev] = useState(0)
  useEffect(() => subscribeSnapshot(() => setStoreRev((r) => r + 1)), [])

  const workspace = bucket ?? undefined
  const key = listUrl(workspace, sessionId)
  const snap = getSharedSnapshot(key)

  useEffect(() => {
    if (workspace === undefined && sessionId === undefined) return
    if (getSharedSnapshot(key) !== undefined) return
    const ctrl = new AbortController()
    const tid = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS)
    fetch(key, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((data: Snapshot) => {
        if (data?.ok === true) setSharedSnapshot(key, data)
      })
      .catch(() => { /* keep previous count */ })
      .finally(() => clearTimeout(tid))
    return () => {
      ctrl.abort()
      clearTimeout(tid)
    }
  }, [key, workspace, sessionId])

  const count = snap?.ok === true
    ? (snap.sessions ?? []).filter((n) => !(archMode === 'hide' && n.archived === true)
      && !(bucket === '__global__' && laneV.hidden.has(n.bucket))).length
    : 0

  return h('span', null, t('panel.title') + (count > 0 ? t('fmt.count', { count }) : ''))
}

export const inject = ['slots', 'sidebarRightTabs', 'uiWorkspace', 'locale']

export function apply(ctx: Ctx): void {
  ctx.effect(() => installPanelStyles(), 'session-timeline: scoped styles')
  const localeSrv = ctx.locale
  if (localeSrv !== undefined) {
    ctx.effect(() => localeSrv.register(NS, dictionaries), 'session-timeline: dictionaries')
    T = localeSrv.bind(NS)
  }
  const t: Translate = T
  const seat = localeSrv !== undefined ? { locale: NS } : {}
  const openSession = (id: string): void => {
    try {
      ctx.uiWorkspace?.openSession(id)
    } catch { /* silent when the service is missing */ }
  }
  const Panel = (props: { sessionId?: string; t?: Translate }): ReactNode =>
    h(PanelBoundary, null, h(PanelBody, { sessionId: props.sessionId, openSession, ctx, t: props.t ?? T }))

  ctx.effect(() => ctx.sidebarRightTabs.register({
    id: TAB_ID,
    kind: TAB_KIND,
    priority: 'extension',
    title: () => t('panel.title'),
    guide: [{
      id: 'session-timeline',
      order: 91,
      title: () => t('panel.title'),
      description: () => t('guide.description'),
      icon: P.IconBranchOutlineRegular,
    }],
  }), 'session-timeline: tab type')
  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register(
    { name: 'sidebar.right.pane.tab', key: TAB_ID, ...seat },
    Panel,
  )), 'session-timeline: tab body')
  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register(
    { name: 'sidebar.right.pane.tab.title', key: TAB_ID, ...seat },
    TabTitle,
  )), 'session-timeline: tab title')
}
