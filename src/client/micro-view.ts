/**
 * Micro Subgraph View: compact layered DAG (<=220px height), breadcrumb return,
 * honest Turn-to-Successor bidirectional bridge, live turnOutline subscription,
 * and accordion turn dialog with MarkdownText + [Locate].
 */
import type { ChainGroup } from '../geometry/chains.js'
import { displayKind, lineageDegrees } from '../geometry/lineage.js'
import {
  buildTurnBridge,
  computeSubgraphLayout,
  SUB_NODE_H,
  SUB_NODE_W,
  subgraphEdgePath,
} from '../geometry/subgraph.js'
import { DragOverlay, useDragLink } from './drag-link.js'
import type { Translate } from './locales.js'
import {
  ACCENT,
  API_BASE,
  AXIS,
  BRANCH,
  ClockIcon,
  type Ctx,
  DIM,
  FETCH_TIMEOUT_MS,
  findChatRow,
  FIRST_NUDGE,
  fmt,
  fmtDate,
  h,
  type HandoffTurnView,
  LAST_NUDGE,
  MANUAL,
  markdownLabelsOf,
  MONO,
  type OutlineTurn,
  P,
  type ProjectionFace,
  React,
  type ReactNode,
  scrollRowIntoView,
  type SessionBindingFace,
  type SessionsFace,
  type ConversationsFace,
  type ConversationBindingFace,
  shortId,
  type SNode,
  type TurnsData,
  type TurnView,
} from './shared.js'

const { useCallback, useEffect, useMemo, useState } = React

export interface MicroViewProps {
  group: ChainGroup<SNode>
  initialFocusId: string
  sessionId?: string
  workspace?: string
  busy: boolean
  t: Translate
  ctx?: Ctx
  openSession: (id: string) => void
  onLink: (from: string, to: string) => void
  onUnlink: (from: string, to: string) => void
  onBack: () => void
}

function nodeBorderColor(
  n: SNode,
  isSelected: boolean,
  isBridged: boolean,
  degIn: number,
  degOut: number,
): string {
  if (isSelected) return ACCENT
  if (isBridged) return LAST_NUDGE
  if (n.handoffFirst && degIn === 0) return FIRST_NUDGE
  if (n.handoffUsed && degOut === 0) return LAST_NUDGE
  return 'var(--dsw-alias-border-l2, rgba(128,128,128,0.35))'
}

export function MicroView(props: MicroViewProps): ReactNode {
  const { group, initialFocusId, sessionId, workspace, busy, t, ctx, openSession, onLink, onUnlink, onBack } = props
  const mdLabels = useMemo(() => markdownLabelsOf(t), [t])
  const dragLink = useDragLink({ disabled: busy, onLink })

  const [selectedId, setSelectedId] = useState<string>(initialFocusId)
  useEffect(() => {
    setSelectedId(initialFocusId)
  }, [group.id, initialFocusId])

  const byId = useMemo(() => new Map(group.nodes.map((n) => [n.id, n])), [group.nodes])
  const sel = byId.get(selectedId) ?? group.head
  const degree = useMemo(() => lineageDegrees(group.edges, group.manualLinks), [group.edges, group.manualLinks])
  const forkChild = useCallback((id: string): boolean => byId.get(id)?.forkMarkerSeq != null, [byId])

  const subLayout = useMemo(
    () => computeSubgraphLayout(group.nodes, group.edges, group.manualLinks, sel.id),
    [group.nodes, group.edges, group.manualLinks, sel.id],
  )

  /* ---- Turn scan + on-demand turn dialog ---- */
  const [selTurn, setSelTurn] = useState<number>(1)
  const [hoveredTurn, setHoveredTurn] = useState<number | null>(null)
  const [dialogOpen, setDialogOpen] = useState<boolean>(true)
  const [turnsData, setTurnsData] = useState<TurnsData | null>(null)
  const [fetchedTurns, setFetchedTurns] = useState<Map<number, TurnView>>(new Map())
  const [turnsEpoch, setTurnsEpoch] = useState(0)

  useEffect(() => {
    setTurnsData(null)
    setFetchedTurns(new Map())
    setSelTurn(1)
    setHoveredTurn(null)
  }, [sel.id, workspace])

  useEffect(() => {
    const q = new URLSearchParams({ session: sel.id })
    if (workspace !== undefined) q.set('workspace', workspace)
    const ctrl = new AbortController()
    const tid = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS)
    fetch(API_BASE + '/turns?' + q.toString(), { signal: ctrl.signal })
      .then((r) => r.json() as Promise<TurnsData & { ok?: boolean }>)
      .then((d) => {
        if (d?.ok === true) {
          setTurnsData({
            turns: d.turns ?? 0,
            turnSeqs: d.turnSeqs,
            first: d.first,
            last: d.last,
            handoffTurns: d.handoffTurns ?? [],
          })
        }
      })
      .catch(() => { /* keep placeholder */ })
      .finally(() => clearTimeout(tid))
    return () => { ctrl.abort(); clearTimeout(tid) }
  }, [sel.id, workspace, turnsEpoch])

  /* ---- Live turnOutline subscription (P2) ---- */
  const isCurrentSession = sessionId !== undefined && sel.id === sessionId
  const [outline, setOutline] = useState<readonly OutlineTurn[] | null>(null)
  useEffect(() => {
    setOutline(null)
    if (!isCurrentSession || sessionId === undefined || ctx?.get === undefined) return
    let face: ProjectionFace | undefined
    try {
      const sessions = ctx.get('sessions') as SessionsFace | undefined
      face = sessions?.binding?.(sessionId)?.session.projections.faceOf('turnOutline')
    } catch { face = undefined }
    if (face === undefined) return
    const read = (): void => {
      const value = face.getSnapshot()
      setOutline(Array.isArray(value) ? (value as OutlineTurn[]) : null)
    }
    read()
    return face.subscribe(read)
  }, [isCurrentSession, sessionId, ctx])

  useEffect(() => {
    if (!isCurrentSession || outline === null) return
    const known = turnsData?.turns ?? 0
    if (outline.length > known) setTurnsEpoch((e) => e + 1)
  }, [outline, isCurrentSession, turnsData?.turns])

  const turnContent = (turn: number): TurnView | undefined => {
    if (turnsData === null || turn < 1 || turn > turnsData.turns) return undefined
    if (turn === 1) return turnsData.first
    if (turn === turnsData.turns) return turnsData.last
    const ht = (turnsData.handoffTurns ?? []).find((x: HandoffTurnView) => x.turn === turn)
    if (ht !== undefined) return ht
    return fetchedTurns.get(turn)
  }

  const fetchTurn = (turn: number): void => {
    if (fetchedTurns.has(turn)) return
    const q = new URLSearchParams({ session: sel.id, turn: String(turn) })
    if (workspace !== undefined) q.set('workspace', workspace)
    const ctrl = new AbortController()
    const tid = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS)
    fetch(API_BASE + '/turns?' + q.toString(), { signal: ctrl.signal })
      .then((r) => r.json() as Promise<{ ok?: boolean; data?: TurnView }>)
      .then((d) => {
        if (d?.ok === true && d.data !== undefined) {
          setFetchedTurns((prev) => { const next = new Map(prev); next.set(turn, d.data as TurnView); return next })
        }
      })
      .catch(() => { /* keep placeholder */ })
      .finally(() => clearTimeout(tid))
  }

  const selectTurn = (turn: number): void => {
    setSelTurn(turn)
    setDialogOpen(true)
    if (turnContent(turn) === undefined) fetchTurn(turn)
  }

  /* ---- Jump-to-conversation (P3) ---- */
  const [jumping, setJumping] = useState(false)
  const conversationOf = (target: string): ConversationBindingFace | undefined => {
    try { return (ctx?.get?.('uiConversation') as ConversationsFace | undefined)?.binding?.(target) } catch { return undefined }
  }
  const sessionFaceOf = (target: string): SessionBindingFace | undefined => {
    try { return (ctx?.get?.('sessions') as SessionsFace | undefined)?.binding?.(target) } catch { return undefined }
  }
  const locateSeqFor = (turn: number): number | undefined => {
    const outlineSeq = isCurrentSession ? outline?.find((item) => item.turn === turn)?.seq : undefined
    if (outlineSeq !== undefined) return outlineSeq
    const turnSeq = turnContent(turn)?.seq
    return typeof turnSeq === 'number' && turnSeq >= 0 ? turnSeq : undefined
  }
  const jumpToTurn = (turn: number): void => {
    if (jumping) return
    const target = sel.id
    const seq = locateSeqFor(turn)
    if (seq === undefined) return
    setJumping(true)
    try { openSession(target) } catch { /* best-effort */ }
    const scrollPoll = (left: number): void => {
      const items = conversationOf(target)?.target?.('chat')?.getSnapshot()?.navigation?.items?.() ?? []
      const anchor = items.find((item) => item.turn === turn)?.anchorKey
      if (anchor !== undefined) {
        const row = findChatRow(target, anchor)
        if (row !== null) { scrollRowIntoView(row); setJumping(false); return }
      }
      if (left <= 0) { setJumping(false); return }
      requestAnimationFrame(() => scrollPoll(left - 1))
    }
    const facePoll = (left: number): void => {
      const face = sessionFaceOf(target)
      if (face !== undefined) {
        try { conversationOf(target)?.activate?.('chat') } catch { /* ignore */ }
        face.session.loadThrough(seq).then(() => scrollPoll(60)).catch(() => setJumping(false))
        return
      }
      if (left <= 0) { setJumping(false); return }
      requestAnimationFrame(() => facePoll(left - 1))
    }
    facePoll(40)
  }

  /* ---- Honest Turn-to-Successor Bridge ---- */
  const bridge = useMemo(() => {
    const outEdges = group.edges.filter((e) => e.from === sel.id)
    const manualOut = group.manualLinks.filter((l) => l.from === sel.id)
    return buildTurnBridge(
      sel.handoffHits,
      turnsData?.turnSeqs ?? [],
      outEdges,
      manualOut,
      (id) => byId.get(id)?.forkMarkerSeq,
    )
  }, [group.edges, group.manualLinks, sel.id, sel.handoffHits, turnsData?.turnSeqs, byId])

  const activeTurn = hoveredTurn ?? selTurn
  const exactTargets = useMemo(() => {
    const s = new Set<string>()
    for (const l of bridge.exactLinks) if (l.turn === activeTurn) s.add(l.targetId)
    return s
  }, [bridge.exactLinks, activeTurn])
  const isAmbiguousActive = bridge.ambiguousTurns.has(activeTurn)
  const bridgedTargets = useMemo(() => {
    const s = new Set<string>(exactTargets)
    if (isAmbiguousActive) for (const id of bridge.ambiguousTargets) s.add(id)
    return s
  }, [exactTargets, isAmbiguousActive, bridge.ambiguousTargets])

  const exactBridgeForSel = bridge.exactLinks.filter((l) => l.turn === selTurn)
  const isAmbiguousSel = bridge.ambiguousTurns.has(selTurn)

  /* ---- Lineage arrows for selected node ---- */
  const selManualIn = group.manualLinks.filter((l) => l.to === sel.id)
  const selManualOut = group.manualLinks.filter((l) => l.from === sel.id)
  const selOut = [
    ...group.edges.filter((e) => e.from === sel.id).map((e) => ({
      id: e.to,
      branch: displayKind(e, degree, forkChild) === 'branch',
      manual: false,
      unlink: null as { from: string; to: string } | null,
    })),
    ...selManualOut.map((l) => ({
      id: l.to,
      branch: (degree.get(sel.id)?.out ?? 0) >= 2,
      manual: true,
      unlink: l,
    })),
  ]
  const titleOf = (id: string): string => byId.get(id)?.title ?? t('node.untitled')

  const focusEdgeTurn = (fromId: string, toId: string): void => {
    if (fromId !== sel.id) return
    const exact = bridge.exactLinks.find((l) => l.targetId === toId)
    if (exact !== undefined) { selectTurn(exact.turn); return }
    if (bridge.ambiguousTargets.has(toId) && sel.handoffHits.length > 0) {
      selectTurn(sel.handoffHits[0]!.turn)
    }
  }

  return h('div', { style: { flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column', gap: 8 } },
    /* Breadcrumb header */
    h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
      h(P.Button, {
        className: 'st-hit-target',
        variant: 'ghost',
        size: 'sm',
        onClick: onBack,
      }, '← ' + t('micro.back')),
      h('span', {
        style: {
          fontSize: 12.5, fontWeight: 600, flex: 1, minWidth: 0,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        },
      }, group.head.title ?? t('node.untitled')),
      h(P.Tag, { tone: 'neutral' }, t('feed.chainCount', { count: group.nodes.length })),
      subLayout.windowed
        ? h('span', { style: { fontSize: 11, color: DIM } }, t('micro.windowed', { total: group.nodes.length }))
        : null,
    ),

    /* Compact layered DAG (<= 220px) */
    h('div', {
      style: {
        flex: '0 0 auto',
        maxHeight: 220,
        overflow: 'auto',
        border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.25))',
        borderRadius: 8,
        background: 'var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,0.03))',
      },
    },
      h('div', { style: { position: 'relative', width: subLayout.innerW, height: subLayout.innerH } },
        h('svg', {
          width: subLayout.innerW,
          height: subLayout.innerH,
          style: { position: 'absolute', inset: 0 },
        },
          h('defs', null,
            h('marker', { id: 'st-sub-handoff', markerWidth: 7, markerHeight: 7, refX: 6, refY: 3.5, orient: 'auto' },
              h('path', { d: 'M0,0 L7,3.5 L0,7 z', fill: ACCENT })),
            h('marker', { id: 'st-sub-branch', markerWidth: 7, markerHeight: 7, refX: 6, refY: 3.5, orient: 'auto' },
              h('path', { d: 'M0,0 L7,3.5 L0,7 z', fill: BRANCH })),
            h('marker', { id: 'st-sub-manual', markerWidth: 7, markerHeight: 7, refX: 6, refY: 3.5, orient: 'auto' },
              h('path', { d: 'M0,0 L7,3.5 L0,7 z', fill: MANUAL })),
          ),
          ...subLayout.edges.map((e, i) => {
            const fb = subLayout.boxById.get(e.from)
            const tb = subLayout.boxById.get(e.to)
            if (fb === undefined || tb === undefined) return null
            const kind = displayKind(e, degree, forkChild)
            const isHighlighted = e.from === sel.id && bridgedTargets.has(e.to)
            const d = subgraphEdgePath(fb, tb, i)
            return h('g', {
              key: 'se-' + String(i),
              style: e.from === sel.id ? { cursor: 'pointer' } : undefined,
              onClick: (): void => focusEdgeTurn(e.from, e.to),
            },
              h('path', {
                d,
                fill: 'none',
                stroke: kind === 'branch' ? BRANCH : ACCENT,
                strokeWidth: isHighlighted ? 2.8 : 1.6,
                markerEnd: kind === 'branch' ? 'url(#st-sub-branch)' : 'url(#st-sub-handoff)',
                opacity: isHighlighted ? 1 : 0.78,
              }),
              h('path', { d, fill: 'none', stroke: 'transparent', strokeWidth: 10 }),
            )
          }),
          ...subLayout.manualLinks.map((l, i) => {
            const fb = subLayout.boxById.get(l.from)
            const tb = subLayout.boxById.get(l.to)
            if (fb === undefined || tb === undefined) return null
            const isHighlighted = l.from === sel.id && bridgedTargets.has(l.to)
            const d = subgraphEdgePath(fb, tb, i + 2)
            return h('path', {
              key: 'sm-' + String(i),
              d,
              fill: 'none',
              stroke: MANUAL,
              strokeWidth: isHighlighted ? 2.6 : 1.6,
              strokeDasharray: '6 4',
              markerEnd: 'url(#st-sub-manual)',
              opacity: isHighlighted ? 1 : 0.88,
            })
          }),
        ),
        ...subLayout.nodes.map((n) => {
          const box = subLayout.boxById.get(n.id)
          if (box === undefined) return null
          const isSel = n.id === sel.id
          const isCurrent = sessionId !== undefined && n.id === sessionId
          const isBridged = bridgedTargets.has(n.id)
          const isDropTarget = dragLink.hoverTargetId === n.id
          const isDraggingSource = dragLink.draggingId === n.id
          const deg = degree.get(n.id)
          const border = nodeBorderColor(n, isSel, isBridged, deg?.in ?? 0, deg?.out ?? 0)
          return h('div', {
            key: n.id,
            'data-drop-session-id': n.id,
            className: 'st-dag-node' + (isDropTarget ? ' st-drop-active' : ''),
            role: 'button',
            tabIndex: 0,
            title: t('node.hint'),
            onPointerDown: (ev: React.PointerEvent<HTMLDivElement>): void => dragLink.startDrag(ev, n),
            onClick: (): void => {
              if (dragLink.consumeSuppressClick()) return
              setSelectedId(n.id)
            },
            onDoubleClick: (): void => openSession(n.id),
            onKeyDown: (ev: React.KeyboardEvent): void => {
              if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); setSelectedId(n.id) }
            },
            style: {
              position: 'absolute',
              left: box.x,
              top: box.y,
              width: SUB_NODE_W,
              height: SUB_NODE_H,
              boxSizing: 'border-box',
              padding: '5px 8px',
              borderRadius: 7,
              cursor: 'pointer',
              userSelect: 'none',
              opacity: isDraggingSource ? 0.35 : (n.archived === true ? 0.82 : 1),
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              background: isSel
                ? 'var(--dsw-alias-interactive-bg-hover, rgba(59,130,246,0.10))'
                : 'var(--st-surface-elevated)',
              border: (isSel || isBridged ? '2px ' : n.archived === true ? '1.5px ' : '1px ')
                + (n.archived === true ? 'dashed ' : 'solid ')
                + (n.archived === true && !isSel && !isBridged ? 'var(--dsw-alias-border-l1, rgba(148,163,184,0.55))' : border),
            },
          },
            h('div', {
              style: {
                display: 'flex',
                alignItems: 'center',
                gap: 4,
                minWidth: 0,
              },
            },
              n.scheduled === true ? ClockIcon({ title: t('node.scheduled') }) : null,
              h('span', {
                style: {
                  fontSize: 11.5,
                  fontWeight: isSel || isCurrent ? 600 : 500,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                },
              }, (isCurrent ? '● ' : '') + (n.title ?? t('node.untitled'))),
            ),
            h('div', {
              style: {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 10.5,
                fontFamily: MONO,
                color: DIM,
              },
            },
              h('span', null, fmtDate(n.createdAt)),
              n.origin === 'rewind'
                ? h('span', { style: { color: BRANCH } }, t('node.tag.rewind'))
                : (n.handoffUsed || (n.seeded && n.forkMarkerSeq == null))
                ? h('span', { style: { color: LAST_NUDGE } }, 'handoff')
                : n.forkMarkerSeq != null
                  ? h('span', { style: { color: BRANCH } }, 'fork')
                  : null,
            ),
          )
        }),
      ),
    ),

    /* Selected node detail + Turn-to-Successor Strip + Accordion Dialog */
    h('div', {
      style: {
        flex: '1 1 auto',
        minHeight: 0,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        border: '1px solid var(--dsw-alias-border-l2, rgba(128,128,128,0.25))',
        borderRadius: 8,
        padding: '8px 10px',
      },
    },
      h('div', { style: { display: 'flex', alignItems: 'center', gap: 6 } },
        sel.scheduled === true ? ClockIcon({ title: t('node.scheduled') }) : null,
        h('div', {
          style: {
            fontSize: 13, fontWeight: 600, flex: 1, minWidth: 0,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          },
        }, sel.title ?? t('node.untitled')),
        h(P.Button, {
          className: 'st-hit-target',
          variant: 'ghost',
          size: 'sm',
          onClick: (): void => openSession(sel.id),
        }, t('detail.open')),
      ),
      h('div', {
        title: t('detail.rangeHint'),
        style: {
          color: DIM, fontSize: 11.5, fontFamily: MONO, fontVariantNumeric: 'tabular-nums',
          display: 'flex', alignItems: 'baseline', gap: 5, flexWrap: 'wrap',
        },
      },
        h('span', null, fmt(sel.createdAt)),
        h('span', { style: { opacity: 0.55 } }, '→'),
        h('span', null, fmt(sel.lastAt)),
      ),

      /* Lineage arrows (← parent / → successors) */
      (() => {
        const inItems: ReactNode[] = []
        if (sel.parent !== null) {
          inItems.push(byId.has(sel.parent)
            ? h('span', { key: 'nat', style: { display: 'inline-flex', alignItems: 'center', gap: 4 } },
                h('span', { style: { color: DIM } }, '←'),
                h('span', { style: { cursor: 'pointer', textDecoration: 'underline' }, onClick: (): void => setSelectedId(sel.parent!) }, titleOf(sel.parent)),
                (degree.get(sel.parent)?.out ?? 0) >= 2 ? h('span', { style: { color: BRANCH } }, '⑂') : null)
            : h('span', { key: 'natmiss', style: { color: DIM } }, '← ' + t('lineage.fromMissing', { id: shortId(sel.parent) })))
        }
        for (const l of selManualIn) {
          inItems.push(h('span', { key: 'mi-' + l.from + l.to, style: { display: 'inline-flex', alignItems: 'center', gap: 4 } },
            h('span', { style: { color: DIM } }, '←'),
            h('span', { style: { color: MANUAL } }, titleOf(l.from)),
            h(P.Button, {
              className: 'st-hit-target', variant: 'ghost', size: 'sm', disabled: busy, title: t('link.disconnectTitle'),
              onClick: () => onUnlink(l.from, l.to),
            }, t('link.disconnect'))))
        }
        const outItems = selOut.map((o, i) => h('span', {
          key: 'out-' + String(i),
          style: { display: 'inline-flex', alignItems: 'center', gap: 4 },
        },
          h('span', { style: { color: DIM } }, '→'),
          h('span', {
            style: { cursor: 'pointer', textDecoration: 'underline', ...(o.manual ? { color: MANUAL } : {}) },
            onClick: (): void => { if (byId.has(o.id)) setSelectedId(o.id) },
          }, titleOf(o.id)),
          o.branch ? h('span', { style: { color: BRANCH } }, '⑂') : null,
          o.unlink !== null
            ? h(P.Button, {
                className: 'st-hit-target', variant: 'ghost', size: 'sm', disabled: busy, title: t('link.disconnectTitle'),
                onClick: () => onUnlink(o.unlink!.from, o.unlink!.to),
              }, t('link.disconnect'))
            : null))
        if (inItems.length === 0 && outItems.length === 0) return null
        return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 3, fontSize: 12 } },
          inItems.length > 0 ? h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '2px 10px' } }, inItems) : null,
          outItems.length > 0 ? h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '2px 10px' } }, outItems) : null,
        )
      })(),

      /* Multi-row wrapping Turn Strip (>= 24x24px hit targets, no horizontal scrollbar) */
      turnsData !== null && turnsData.turns > 0
        ? h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4, padding: '2px 0' } },
            ...Array.from({ length: turnsData.turns }, (_, i) => i + 1).map((tn) => {
              const isHandoff = (turnsData.handoffTurns ?? []).some((x) => x.turn === tn)
              const isExact = bridge.exactLinks.some((l) => l.turn === tn)
              const active = tn === selTurn
              return h('button', {
                key: 'tb-' + String(tn),
                type: 'button',
                className: 'st-hit-target',
                title: t('turns.barTitle', { turn: tn }) +
                  (tn === 1 ? t('turns.suffixFirst') : '') +
                  (tn === turnsData.turns ? t('turns.suffixLast') : '') +
                  (isHandoff ? t('turns.suffixHandoff') : ''),
                onClick: (): void => selectTurn(tn),
                onMouseEnter: (): void => setHoveredTurn(tn),
                onMouseLeave: (): void => setHoveredTurn((cur) => (cur === tn ? null : cur)),
                style: {
                  flex: '0 0 auto',
                  minWidth: 26,
                  height: 24,
                  padding: '0 6px',
                  borderRadius: 5,
                  fontSize: 11,
                  fontFamily: MONO,
                  cursor: 'pointer',
                  boxSizing: 'border-box',
                  color: active ? '#ffffff' : 'inherit',
                  background: active ? ACCENT : isHandoff ? 'rgba(180,83,9,0.18)' : 'var(--dsw-alias-state-idle-primary, rgba(128,128,128,0.16))',
                  border: isExact ? '1.5px solid ' + BRANCH : isHandoff ? '1px solid ' + LAST_NUDGE : '1px solid transparent',
                },
              }, String(tn))
            }),
          )
        : (turnsData !== null ? h('div', { style: { color: DIM, fontSize: 11.5 } }, t('turns.none')) : null),

      /* Bridge indicator pill when selected turn links to successor(s) */
      exactBridgeForSel.length > 0
        ? h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: 11.5, color: BRANCH } },
            ...exactBridgeForSel.map((l) => h('span', {
              key: 'br-' + l.targetId,
              style: { cursor: 'pointer', textDecoration: 'underline' },
              onClick: (): void => { if (byId.has(l.targetId)) setSelectedId(l.targetId) },
            }, t('micro.exactBridge', { turn: l.turn, target: titleOf(l.targetId) }))))
        : isAmbiguousSel
          ? h('div', { style: { fontSize: 11.5, color: LAST_NUDGE } }, t('micro.ambiguousBridge', { turn: selTurn }))
          : null,

      /* Accordion Turn Header + Content */
      turnsData !== null && turnsData.turns > 0
        ? h('div', { style: { display: 'flex', alignItems: 'center', gap: 6 } },
            h('span', { style: { color: DIM, fontSize: 11.5, fontVariantNumeric: 'tabular-nums' } },
              t('turns.position', { turn: selTurn, total: turnsData.turns })),
            h(P.Button, {
              className: 'st-hit-target',
              variant: 'ghost',
              size: 'sm',
              disabled: jumping || locateSeqFor(selTurn) === undefined,
              title: t('turns.jumpTitle'),
              onClick: (): void => jumpToTurn(selTurn),
            }, t('turns.jump')),
            h(P.Button, {
              className: 'st-hit-target',
              variant: 'ghost',
              size: 'sm',
              style: { marginLeft: 'auto' },
              onClick: (): void => setDialogOpen((o) => !o),
            }, dialogOpen ? t('micro.collapseTurn') : t('micro.expandTurn')),
          )
        : null,

      dialogOpen && (turnsData === null || turnsData.turns > 0)
        ? h('div', {
            title: t('turns.contentHint'),
            style: {
              flex: '1 1 auto',
              minHeight: 120,
              overflowY: 'auto',
              fontSize: 12,
              lineHeight: 1.45,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
              padding: '6px 8px',
              borderRadius: 6,
              background: 'var(--dsw-alias-interactive-bg-hover, rgba(128,128,128,0.06))',
            },
          },
            turnsData === null
              ? h('span', { style: { color: DIM } }, t('state.loading'))
              : (() => {
                  const tv = turnContent(selTurn)
                  if (tv === undefined) return h('span', { style: { color: DIM } }, t('state.loading'))
                  const userText = tv.user === ''
                    ? h('span', { style: { color: DIM } }, t('turns.noUserText'))
                    : tv.user + (tv.userClipped === true ? t('turns.truncated') : '')
                  return [
                    h('div', {
                      key: 'u',
                      title: t('turns.roleUser'),
                      style: { marginBottom: 6, borderLeft: '2px solid rgba(128,128,128,0.55)', paddingLeft: 8 },
                    }, userText),
                    h('div', {
                      key: 'a',
                      title: t('turns.roleAssistant'),
                      style: { borderLeft: '2px solid ' + AXIS, paddingLeft: 8 },
                    },
                      tv.assistantReasoning === true
                        ? h('div', { style: { color: DIM, fontSize: 11, marginBottom: 2 } }, t('turns.reasoningPrefix'))
                        : null,
                      tv.assistant === ''
                        ? h('span', { style: { color: DIM } }, t('turns.noAssistantReply'))
                        : h(P.MarkdownText, { text: tv.assistant, streaming: false, labels: mdLabels }),
                      tv.assistantClipped === true
                        ? h('span', { style: { color: DIM } }, t('turns.truncated'))
                        : null),
                  ]
                })(),
          )
        : null,
    ),
    h(DragOverlay, { drag: dragLink.activeDrag, snapBack: dragLink.snapBack, nodesById: byId, t }),
  )
}
