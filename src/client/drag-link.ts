/**
 * Animated drag-to-link controller and overlay for Macro Feed and Micro Subgraph.
 *
 * Interaction:
 * - Press and drag (>6px threshold) any session card onto another session card to link.
 * - Floating ghost card follows the pointer alongside a curved dashed orange arrow.
 * - Arrow direction reverses automatically when dragging a newer session onto an older
 *   parent, matching the host's createdAt chronological normalization.
 * - Hovering a multi-session Chain Card for 220ms expands it in-place so the user can
 *   drop directly onto any specific member session inside the chain.
 * - Releasing without a valid drop target smoothly springs the ghost card back to its
 *   origin position (respecting prefers-reduced-motion).
 */
import type { Translate } from './locales.js'
import { DIM, fmtDate, h, MANUAL, MONO, React, type ReactNode, type SNode } from './shared.js'

const { useCallback, useEffect, useRef, useState } = React

const DRAG_THRESHOLD_PX = 6
const CHAIN_EXPAND_DELAY_MS = 220
const SNAP_BACK_MS = 230

export interface RectBox {
  left: number
  top: number
  width: number
  height: number
}

export interface ActiveDrag {
  fromNode: SNode
  originRect: RectBox
  startX: number
  startY: number
  curX: number
  curY: number
  hoverTargetId: string | null
  hoverTargetRect: RectBox | null
  hoverChainId: string | null
}

export interface SnapBackState {
  node: SNode
  originRect: RectBox
  dx: number
  dy: number
  returning: boolean
}

export interface DragLinkApi {
  draggingId: string | null
  hoverTargetId: string | null
  expandedChainId: string | null
  activeDrag: ActiveDrag | null
  snapBack: SnapBackState | null
  startDrag: (ev: React.PointerEvent<HTMLElement>, node: SNode) => void
  consumeSuppressClick: () => boolean
}

function toRectBox(el: Element): RectBox {
  const r = el.getBoundingClientRect()
  return { left: r.left, top: r.top, width: r.width, height: r.height }
}

function hitTestDrop(clientX: number, clientY: number, fromId: string): {
  targetId: string | null
  targetRect: RectBox | null
  chainId: string | null
} {
  if (typeof document === 'undefined' || typeof document.elementFromPoint !== 'function') {
    return { targetId: null, targetRect: null, chainId: null }
  }
  const el = document.elementFromPoint(clientX, clientY)
  if (el === null) return { targetId: null, targetRect: null, chainId: null }
  const sessionEl = el.closest('[data-drop-session-id]')
  const chainEl = el.closest('[data-drop-chain-id]')
  const rawSessionId = sessionEl?.getAttribute('data-drop-session-id') ?? null
  const targetId = rawSessionId !== null && rawSessionId !== fromId ? rawSessionId : null
  const targetRect = targetId !== null && sessionEl !== null ? toRectBox(sessionEl) : null
  const chainId = chainEl?.getAttribute('data-drop-chain-id') ?? null
  return { targetId, targetRect, chainId }
}

export function useDragLink(opts: {
  disabled?: boolean
  onLink: (from: string, to: string) => void
}): DragLinkApi {
  const { disabled = false, onLink } = opts
  const [activeDrag, setActiveDrag] = useState<ActiveDrag | null>(null)
  const [expandedChainId, setExpandedChainId] = useState<string | null>(null)
  const [snapBack, setSnapBack] = useState<SnapBackState | null>(null)

  const onLinkRef = useRef(onLink)
  onLinkRef.current = onLink
  const suppressClickRef = useRef(false)
  const expandTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pendingChainRef = useRef<string | null>(null)
  const snapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const cleanupRef = useRef<(() => void) | null>(null)

  const clearExpandTimer = useCallback((): void => {
    if (expandTimerRef.current !== null) {
      clearTimeout(expandTimerRef.current)
      expandTimerRef.current = null
    }
    pendingChainRef.current = null
  }, [])

  useEffect(() => () => {
    clearExpandTimer()
    if (snapTimerRef.current !== null) clearTimeout(snapTimerRef.current)
    cleanupRef.current?.()
  }, [clearExpandTimer])

  const triggerSnapBack = useCallback((drag: ActiveDrag): void => {
    if (snapTimerRef.current !== null) clearTimeout(snapTimerRef.current)
    const dx = drag.curX - drag.startX
    const dy = drag.curY - drag.startY
    setSnapBack({ node: drag.fromNode, originRect: drag.originRect, dx, dy, returning: false })
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setSnapBack((cur) => (cur !== null ? { ...cur, returning: true } : null))
      })
    })
    snapTimerRef.current = setTimeout(() => {
      snapTimerRef.current = null
      setSnapBack(null)
    }, SNAP_BACK_MS)
  }, [])

  const startDrag = useCallback((ev: React.PointerEvent<HTMLElement>, node: SNode): void => {
    if (disabled || ev.button !== 0) return
    const tgt = ev.target as HTMLElement | null
    if (tgt !== null && tgt.closest('button, a, input, select, textarea') !== null) return

    cleanupRef.current?.()
    const originRect = toRectBox(ev.currentTarget)
    const startX = ev.clientX
    const startY = ev.clientY
    let moved = false
    let latest: ActiveDrag | null = null

    const onMove = (me: PointerEvent): void => {
      const dx = me.clientX - startX
      const dy = me.clientY - startY
      if (!moved) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return
        moved = true
        suppressClickRef.current = true
      }
      me.preventDefault()
      const hit = hitTestDrop(me.clientX, me.clientY, node.id)
      latest = {
        fromNode: node,
        originRect,
        startX,
        startY,
        curX: me.clientX,
        curY: me.clientY,
        hoverTargetId: hit.targetId,
        hoverTargetRect: hit.targetRect,
        hoverChainId: hit.chainId,
      }
      setActiveDrag(latest)

      if (hit.chainId !== null) {
        if (pendingChainRef.current !== hit.chainId) {
          clearExpandTimer()
          pendingChainRef.current = hit.chainId
          const cid = hit.chainId
          expandTimerRef.current = setTimeout(() => {
            expandTimerRef.current = null
            setExpandedChainId(cid)
          }, CHAIN_EXPAND_DELAY_MS)
        }
      } else {
        clearExpandTimer()
      }
    }

    const finish = (cancelled: boolean): void => {
      cleanup()
      clearExpandTimer()
      setExpandedChainId(null)
      setActiveDrag(null)
      if (!moved || latest === null) return
      if (!cancelled && latest.hoverTargetId !== null && latest.hoverTargetId !== node.id) {
        onLinkRef.current(node.id, latest.hoverTargetId)
      } else {
        triggerSnapBack(latest)
      }
      setTimeout(() => { suppressClickRef.current = false }, 0)
    }

    const onUp = (): void => finish(false)
    const onCancel = (): void => finish(true)
    const onKey = (ke: KeyboardEvent): void => {
      if (ke.key === 'Escape') finish(true)
    }

    const cleanup = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('keydown', onKey)
      cleanupRef.current = null
    }

    cleanupRef.current = cleanup
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('keydown', onKey)
  }, [disabled, clearExpandTimer, triggerSnapBack])

  const consumeSuppressClick = useCallback((): boolean => {
    if (!suppressClickRef.current) return false
    suppressClickRef.current = false
    return true
  }, [])

  return {
    draggingId: activeDrag?.fromNode.id ?? null,
    hoverTargetId: activeDrag?.hoverTargetId ?? null,
    expandedChainId,
    activeDrag,
    snapBack,
    startDrag,
    consumeSuppressClick,
  }
}

export function DragOverlay(props: {
  drag: ActiveDrag | null
  snapBack: SnapBackState | null
  nodesById: ReadonlyMap<string, SNode>
  t: Translate
}): ReactNode {
  const { drag, snapBack, nodesById, t } = props
  if (drag === null && snapBack === null) return null

  const items: ReactNode[] = []

  if (drag !== null) {
    const ox = drag.originRect.left + drag.originRect.width / 2
    const oy = drag.originRect.top + drag.originRect.height / 2
    const tx = drag.hoverTargetRect !== null
      ? drag.hoverTargetRect.left + drag.hoverTargetRect.width / 2
      : drag.curX
    const ty = drag.hoverTargetRect !== null
      ? drag.hoverTargetRect.top + drag.hoverTargetRect.height / 2
      : drag.curY
    const targetNode = drag.hoverTargetId !== null ? nodesById.get(drag.hoverTargetId) : undefined
    const reverse = targetNode !== undefined && drag.fromNode.createdAt > targetNode.createdAt
    const sx = reverse ? tx : ox
    const sy = reverse ? ty : oy
    const ex = reverse ? ox : tx
    const ey = reverse ? oy : ty
    const mx = (sx + ex) / 2
    const my = (sy + ey) / 2
    const bend = Math.min(48, Math.hypot(ex - sx, ey - sy) * 0.22)
    const pathD = `M ${sx} ${sy} Q ${mx + bend} ${my}, ${ex} ${ey}`

    items.push(
      h('svg', {
        key: 'st-drag-svg',
        style: {
          position: 'fixed',
          inset: 0,
          width: '100vw',
          height: '100vh',
          pointerEvents: 'none',
          zIndex: 9998,
        },
      },
        h('defs', null,
          h('marker', {
            id: 'st-drag-arrow',
            markerWidth: 8,
            markerHeight: 8,
            refX: 6.5,
            refY: 4,
            orient: 'auto',
          },
            h('path', { d: 'M0,0.5 L7.5,4 L0,7.5 z', fill: MANUAL }),
          ),
        ),
        h('circle', { cx: ox, cy: oy, r: 4, fill: MANUAL, opacity: 0.85 }),
        h('path', {
          d: pathD,
          fill: 'none',
          stroke: MANUAL,
          strokeWidth: 2.2,
          strokeDasharray: '6 4',
          markerEnd: 'url(#st-drag-arrow)',
          opacity: 0.95,
        }),
      ),
    )

    const dx = drag.curX - drag.startX
    const dy = drag.curY - drag.startY
    const ghostW = Math.min(260, Math.max(160, drag.originRect.width))
    items.push(
      h('div', {
        key: 'st-drag-ghost',
        style: {
          position: 'fixed',
          left: drag.originRect.left,
          top: drag.originRect.top,
          width: ghostW,
          transform: `translate3d(${dx}px, ${dy}px, 0) scale(1.02)`,
          pointerEvents: 'none',
          zIndex: 9999,
          padding: '6px 10px',
          borderRadius: 8,
          boxSizing: 'border-box',
          background: 'var(--st-surface-elevated)',
          border: '1.5px solid ' + MANUAL,
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.32)',
          opacity: 0.94,
          display: 'flex',
          flexDirection: 'column',
          gap: 2,
        },
      },
        h('div', {
          style: {
            fontSize: 12,
            fontWeight: 600,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          },
        }, drag.fromNode.title ?? t('node.untitled')),
        h('div', {
          style: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 6,
            fontSize: 10.5,
          },
        },
          h('span', { style: { fontFamily: MONO, color: DIM } }, fmtDate(drag.fromNode.createdAt)),
          h('span', { style: { color: MANUAL, fontWeight: 500 } },
            drag.hoverTargetId !== null ? t('drag.dropToLink') : t('drag.pickNode')),
        ),
      ),
    )
  } else if (snapBack !== null) {
    const ghostW = Math.min(260, Math.max(160, snapBack.originRect.width))
    items.push(
      h('div', {
        key: 'st-drag-snap',
        className: 'st-drag-ghost-snap',
        style: {
          position: 'fixed',
          left: snapBack.originRect.left,
          top: snapBack.originRect.top,
          width: ghostW,
          transform: snapBack.returning
            ? 'translate3d(0px, 0px, 0) scale(1)'
            : `translate3d(${snapBack.dx}px, ${snapBack.dy}px, 0) scale(1.02)`,
          opacity: snapBack.returning ? 0.15 : 0.92,
          pointerEvents: 'none',
          zIndex: 9999,
          padding: '6px 10px',
          borderRadius: 8,
          boxSizing: 'border-box',
          background: 'var(--st-surface-elevated)',
          border: '1.5px solid ' + MANUAL,
          boxShadow: '0 4px 14px rgba(0, 0, 0, 0.22)',
        },
      },
        h('div', {
          style: {
            fontSize: 12,
            fontWeight: 600,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          },
        }, snapBack.node.title ?? t('node.untitled')),
      ),
    )
  }

  return h(React.Fragment, null, ...items)
}
