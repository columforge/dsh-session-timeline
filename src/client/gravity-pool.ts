/**
 * Gravity Pool (引力球池) — playful 2D shaded-sphere physics overlay.
 *
 * - Melts visible session bars into 2D glossy spheres with volume shadows and specular highlights.
 * - Drops them under gravity with a gentle leftward bias so they pile up on the left side.
 * - Multi-session chain cards disintegrate into individual member spheres that fall one by one,
 *   then mutually attract at the bottom and fuse inside a larger translucent glass sphere.
 * - Triggering rewind plays the motion in reverse, unpacking spheres smoothly back into their
 *   original rectangular session bars.
 */
import { h, React, type ReactNode } from './shared.js'

const { useEffect, useRef } = React

export interface GravityOriginItem {
  id: string
  chainId: string | null
  memberIndex: number
  memberTotal: number
  title: string
  color: string
  archived: boolean
  x: number
  y: number
  w: number
  h: number
}

interface Ball {
  id: string
  chainId: string | null
  title: string
  color: string
  archived: boolean
  originX: number
  originY: number
  originW: number
  originH: number
  r: number
  delayMs: number
  x: number
  y: number
  vx: number
  vy: number
  rx: number
  ry: number
  morph: number
}

interface ChainBubble {
  chainId: string
  members: Ball[]
  color: string
  cx: number
  cy: number
  outerR: number
  alpha: number
  readyMs: number
}

const GRAVITY_Y = 1480
const GRAVITY_X = -190
const MORPH_MS = 250
const REWIND_MS = 740
const RESTITUTION = 0.36
const DAMPING = 0.992

function easeOutCubic(t: number): number {
  const k = 1 - Math.max(0, Math.min(1, t))
  return 1 - k * k * k
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  hVal: number,
  radius: number,
): void {
  const r = Math.min(radius, w / 2, hVal / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + hVal, r)
  ctx.arcTo(x + w, y + hVal, x, y + hVal, r)
  ctx.arcTo(x, y + hVal, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function drawBall(ctx: CanvasRenderingContext2D, b: Ball, morph: number): void {
  const m = Math.max(0, Math.min(1, morph))
  if (m < 0.98) {
    const w = b.originW + (b.r * 2 - b.originW) * m
    const hh = b.originH + (b.r * 2 - b.originH) * m
    const rad = 7 + (b.r - 7) * m
    const lx = b.x - w / 2
    const ly = b.y - hh / 2
    ctx.save()
    ctx.shadowColor = 'rgba(0, 0, 0, 0.28)'
    ctx.shadowBlur = 6 + 6 * m
    ctx.shadowOffsetX = 2
    ctx.shadowOffsetY = 4
    drawRoundedRect(ctx, lx, ly, w, hh, rad)
    ctx.fillStyle = b.color
    ctx.fill()
    ctx.restore()

    ctx.save()
    drawRoundedRect(ctx, lx, ly, w, hh, rad)
    const sheen = ctx.createLinearGradient(lx, ly, lx, ly + hh)
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.28)')
    sheen.addColorStop(0.55, 'rgba(255, 255, 255, 0.02)')
    sheen.addColorStop(1, 'rgba(0, 0, 0, 0.28)')
    ctx.fillStyle = sheen
    ctx.fill()
    if (b.archived) {
      ctx.setLineDash([4, 3])
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)'
      ctx.lineWidth = 1.4
      ctx.stroke()
    }
    if (m < 0.45) {
      ctx.globalAlpha = 1 - m / 0.45
      ctx.fillStyle = '#ffffff'
      ctx.font = '500 11.5px system-ui, -apple-system, sans-serif'
      ctx.textBaseline = 'middle'
      ctx.save()
      ctx.clip()
      ctx.fillText(b.title, lx + 10, b.y)
      ctx.restore()
    }
    ctx.restore()
    return
  }

  /* Pure 2D shaded sphere with drop shadow, radial volume gradient & specular highlight */
  ctx.save()
  const shadowGrad = ctx.createRadialGradient(b.x + 2.5, b.y + 4.5, b.r * 0.15, b.x + 2.5, b.y + 4.5, b.r * 1.12)
  shadowGrad.addColorStop(0, 'rgba(0, 0, 0, 0.36)')
  shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = shadowGrad
  ctx.beginPath()
  ctx.arc(b.x + 2.5, b.y + 4.5, b.r * 1.12, 0, Math.PI * 2)
  ctx.fill()

  ctx.beginPath()
  ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
  ctx.fillStyle = b.color
  ctx.fill()

  const shade = ctx.createRadialGradient(
    b.x - b.r * 0.34,
    b.y - b.r * 0.34,
    b.r * 0.08,
    b.x,
    b.y,
    b.r,
  )
  shade.addColorStop(0, 'rgba(255, 255, 255, 0.56)')
  shade.addColorStop(0.38, 'rgba(255, 255, 255, 0.06)')
  shade.addColorStop(0.76, 'rgba(0, 0, 0, 0.16)')
  shade.addColorStop(1, 'rgba(0, 0, 0, 0.46)')
  ctx.fillStyle = shade
  ctx.fill()

  /* Crisp top-left specular gleam */
  ctx.fillStyle = 'rgba(255, 255, 255, 0.62)'
  ctx.beginPath()
  ctx.ellipse(b.x - b.r * 0.32, b.y - b.r * 0.34, b.r * 0.26, b.r * 0.15, -0.55, 0, Math.PI * 2)
  ctx.fill()

  /* Bottom-right bounce rim */
  ctx.strokeStyle = b.archived ? 'rgba(255, 255, 255, 0.58)' : 'rgba(255, 255, 255, 0.22)'
  ctx.lineWidth = b.archived ? 1.4 : 1
  if (b.archived) ctx.setLineDash([3, 2.5])
  ctx.beginPath()
  ctx.arc(b.x, b.y, b.r - 0.5, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

function drawChainBubbleShell(ctx: CanvasRenderingContext2D, bubble: ChainBubble): void {
  if (bubble.alpha <= 0.02) return
  ctx.save()
  ctx.globalAlpha = bubble.alpha

  /* Outer glass sphere fill */
  const glass = ctx.createRadialGradient(
    bubble.cx - bubble.outerR * 0.3,
    bubble.cy - bubble.outerR * 0.32,
    bubble.outerR * 0.1,
    bubble.cx,
    bubble.cy,
    bubble.outerR,
  )
  glass.addColorStop(0, 'rgba(255, 255, 255, 0.30)')
  glass.addColorStop(0.55, 'rgba(255, 255, 255, 0.07)')
  glass.addColorStop(0.86, 'rgba(148, 163, 184, 0.18)')
  glass.addColorStop(1, 'rgba(15, 23, 42, 0.34)')

  ctx.beginPath()
  ctx.arc(bubble.cx, bubble.cy, bubble.outerR, 0, Math.PI * 2)
  ctx.fillStyle = glass
  ctx.fill()

  /* Tinted rim + highlight crescent */
  ctx.strokeStyle = bubble.color
  ctx.lineWidth = 1.6
  ctx.globalAlpha = bubble.alpha * 0.65
  ctx.stroke()

  ctx.globalAlpha = bubble.alpha * 0.55
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)'
  ctx.lineWidth = 2.2
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.arc(bubble.cx, bubble.cy, bubble.outerR - 3.5, Math.PI * 1.12, Math.PI * 1.42)
  ctx.stroke()
  ctx.restore()
}

function drawChainBubbleShadow(ctx: CanvasRenderingContext2D, bubble: ChainBubble): void {
  if (bubble.alpha <= 0.02) return
  ctx.save()
  ctx.globalAlpha = bubble.alpha
  const sg = ctx.createRadialGradient(
    bubble.cx + 3,
    bubble.cy + 6,
    bubble.outerR * 0.2,
    bubble.cx + 3,
    bubble.cy + 6,
    bubble.outerR * 1.15,
  )
  sg.addColorStop(0, 'rgba(0, 0, 0, 0.32)')
  sg.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = sg
  ctx.beginPath()
  ctx.arc(bubble.cx + 3, bubble.cy + 6, bubble.outerR * 1.15, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function buildSimulation(items: readonly GravityOriginItem[]): { balls: Ball[]; bubbles: ChainBubble[] } {
  const balls: Ball[] = []
  const byChain = new Map<string, Ball[]>()

  for (let i = 0; i < items.length; i += 1) {
    const it = items[i]!
    const isChainMember = it.chainId !== null && it.memberTotal > 1
    const r = isChainMember ? 12 : 16
    const slotW = isChainMember ? Math.max(26, it.w / it.memberTotal) : it.w
    const ox = isChainMember ? it.x + slotW * it.memberIndex : it.x
    const cx = ox + slotW / 2
    const cy = it.y + it.h / 2
    const delayMs = isChainMember ? i * 22 + it.memberIndex * 115 : i * 26
    const ball: Ball = {
      id: it.id,
      chainId: it.chainId,
      title: it.title,
      color: it.color,
      archived: it.archived,
      originX: ox,
      originY: it.y,
      originW: slotW,
      originH: it.h,
      r,
      delayMs,
      x: cx,
      y: cy,
      vx: ((i % 3) - 1) * 18 - 25,
      vy: 0,
      rx: cx,
      ry: cy,
      morph: 0,
    }
    balls.push(ball)
    if (isChainMember && it.chainId !== null) {
      const list = byChain.get(it.chainId)
      if (list === undefined) byChain.set(it.chainId, [ball])
      else list.push(ball)
    }
  }

  const bubbles: ChainBubble[] = []
  for (const [chainId, members] of byChain) {
    if (members.length < 2) continue
    const readyMs = Math.max(...members.map((m) => m.delayMs)) + 520
    bubbles.push({
      chainId,
      members,
      color: members[0]!.color,
      cx: members[0]!.x,
      cy: members[0]!.y,
      outerR: 28,
      alpha: 0,
      readyMs,
    })
  }
  return { balls, bubbles }
}

function stepPhysics(
  balls: Ball[],
  bubbles: ChainBubble[],
  elapsedMs: number,
  dt: number,
  W: number,
  H: number,
  pointer: { x: number; y: number; active: boolean },
): void {
  const pad = 6
  const activeBalls: Ball[] = []
  for (const b of balls) {
    if (elapsedMs < b.delayMs) continue
    b.morph = Math.min(1, (elapsedMs - b.delayMs) / MORPH_MS)
    if (b.morph < 0.25) continue
    activeBalls.push(b)
    b.vx = (b.vx + GRAVITY_X * dt) * DAMPING
    b.vy = (b.vy + GRAVITY_Y * dt) * DAMPING
    if (pointer.active) {
      const pdx = b.x - pointer.x
      const pdy = b.y - pointer.y
      const pdist = Math.hypot(pdx, pdy)
      if (pdist > 1 && pdist < b.r + 36) {
        const push = (1 - pdist / (b.r + 36)) * 680 * dt
        b.vx += (pdx / pdist) * push
        b.vy += (pdy / pdist) * push
      }
    }
    b.x += b.vx * dt
    b.y += b.vy * dt
  }

  /* Mutual attraction for settled multi-session chain members */
  for (const bubble of bubbles) {
    if (elapsedMs < bubble.readyMs) continue
    let sx = 0
    let sy = 0
    for (const m of bubble.members) { sx += m.x; sy += m.y }
    const cx = sx / bubble.members.length
    const cy = sy / bubble.members.length
    let maxDist = 0
    for (const m of bubble.members) {
      const dx = cx - m.x
      const dy = cy - m.y
      const dist = Math.hypot(dx, dy)
      if (dist > 0.5) {
        const pull = Math.min(340, dist * 5.2) * dt
        m.vx += (dx / dist) * pull
        m.vy += (dy / dist) * pull
      }
      if (dist + m.r > maxDist) maxDist = dist + m.r
    }
    bubble.cx = cx
    bubble.cy = cy
    bubble.outerR = maxDist + 6
    const tight = maxDist < bubble.members.length * 14 + 28
    bubble.alpha = Math.min(1, bubble.alpha + (tight ? dt * 2.2 : dt * 0.5))

    /* Gently repel outsiders outside the translucent chain bubble */
    if (bubble.alpha > 0.25) {
      for (const other of activeBalls) {
        if (other.chainId === bubble.chainId) continue
        const dx = other.x - bubble.cx
        const dy = other.y - bubble.cy
        const dist = Math.hypot(dx, dy) || 0.01
        const minD = bubble.outerR + other.r + 1
        if (dist < minD) {
          const overlap = (minD - dist) * 0.55
          const nx = dx / dist
          const ny = dy / dist
          other.x += nx * overlap
          other.y += ny * overlap
          other.vx += nx * 18
        }
      }
    }
  }

  /* Circle-circle + wall collision resolution */
  for (let iter = 0; iter < 3; iter += 1) {
    for (let i = 0; i < activeBalls.length; i += 1) {
      const a = activeBalls[i]!
      for (let j = i + 1; j < activeBalls.length; j += 1) {
        const b = activeBalls[j]!
        const dx = b.x - a.x
        const dy = b.y - a.y
        const dist = Math.hypot(dx, dy) || 0.01
        const minD = a.r + b.r + (a.chainId !== null && a.chainId === b.chainId ? 0.5 : 1.5)
        if (dist >= minD) continue
        const nx = dx / dist
        const ny = dy / dist
        const overlap = (minD - dist) * 0.5
        a.x -= nx * overlap
        a.y -= ny * overlap
        b.x += nx * overlap
        b.y += ny * overlap
        const rvx = b.vx - a.vx
        const rvy = b.vy - a.vy
        const rel = rvx * nx + rvy * ny
        if (rel < 0) {
          const imp = -(1 + RESTITUTION) * rel * 0.5
          a.vx -= imp * nx
          a.vy -= imp * ny
          b.vx += imp * nx
          b.vy += imp * ny
        }
      }
    }
    for (const b of activeBalls) {
      if (b.x < pad + b.r) { b.x = pad + b.r; if (b.vx < 0) b.vx = -b.vx * RESTITUTION }
      if (b.x > W - pad - b.r) { b.x = W - pad - b.r; if (b.vx > 0) b.vx = -b.vx * RESTITUTION }
      if (b.y > H - pad - b.r) {
        b.y = H - pad - b.r
        if (b.vy > 0) b.vy = -b.vy * RESTITUTION
        b.vx *= 0.92
      }
      if (b.y < pad + b.r) { b.y = pad + b.r; if (b.vy < 0) b.vy = -b.vy * RESTITUTION }
    }
  }
}

export function GravityPoolOverlay(props: {
  items: readonly GravityOriginItem[]
  width: number
  height: number
  rewinding: boolean
  onRewindComplete: () => void
}): ReactNode {
  const { items, width, height, rewinding, onRewindComplete } = props
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const rewindingRef = useRef(rewinding)
  const rewindStartRef = useRef<number | null>(null)
  const onCompleteRef = useRef(onRewindComplete)
  onCompleteRef.current = onRewindComplete

  useEffect(() => {
    rewindingRef.current = rewinding
    if (rewinding && rewindStartRef.current === null) {
      rewindStartRef.current = performance.now()
    }
  }, [rewinding])

  useEffect(() => {
    const canvas = canvasRef.current
    if (canvas === null) return
    const ctx = canvas.getContext('2d')
    if (ctx === null) return

    const dpr = Math.max(1, window.devicePixelRatio || 1)
    canvas.width = Math.max(1, Math.round(width * dpr))
    canvas.height = Math.max(1, Math.round(height * dpr))
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const { balls, bubbles } = buildSimulation(items)
    const startMs = performance.now()
    let prevMs = startMs
    let rewindSnapDone = false
    let rafId = 0
    const pointer = { x: -999, y: -999, active: false }

    const onPointerMove = (ev: PointerEvent): void => {
      const rect = canvas.getBoundingClientRect()
      pointer.x = ev.clientX - rect.left
      pointer.y = ev.clientY - rect.top
      pointer.active = true
    }
    const onPointerLeave = (): void => { pointer.active = false }
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerleave', onPointerLeave)

    const frame = (now: number): void => {
      const dt = Math.min(0.032, Math.max(0.004, (now - prevMs) / 1000))
      prevMs = now
      ctx.clearRect(0, 0, width, height)

      if (rewindingRef.current) {
        if (!rewindSnapDone) {
          rewindSnapDone = true
          rewindStartRef.current = now
          for (const b of balls) { b.rx = b.x; b.ry = b.y }
        }
        const elapsed = now - (rewindStartRef.current ?? now)
        const globalT = Math.min(1, elapsed / REWIND_MS)
        for (const bubble of bubbles) {
          bubble.alpha = Math.max(0, bubble.alpha * (1 - Math.min(1, globalT * 2.8)))
        }
        for (let i = 0; i < balls.length; i += 1) {
          const b = balls[i]!
          const stagger = (balls.length - 1 - i) * 10
          const localT = easeOutCubic(Math.max(0, (elapsed - stagger * 0.45) / (REWIND_MS * 0.85)))
          const targetX = b.originX + b.originW / 2
          const targetY = b.originY + b.originH / 2
          const arcLift = Math.sin(localT * Math.PI) * 28
          b.x = b.rx + (targetX - b.rx) * localT
          b.y = b.ry + (targetY - b.ry) * localT - arcLift
          b.morph = 1 - Math.max(0, (localT - 0.62) / 0.38)
        }
        for (const bubble of bubbles) drawChainBubbleShadow(ctx, bubble)
        for (const b of balls) drawBall(ctx, b, b.morph)
        for (const bubble of bubbles) drawChainBubbleShell(ctx, bubble)
        if (elapsed >= REWIND_MS + balls.length * 5) {
          onCompleteRef.current()
          return
        }
      } else {
        const elapsedMs = now - startMs
        stepPhysics(balls, bubbles, elapsedMs, dt, width, height, pointer)
        for (const bubble of bubbles) drawChainBubbleShadow(ctx, bubble)
        for (const b of balls) drawBall(ctx, b, b.morph)
        for (const bubble of bubbles) drawChainBubbleShell(ctx, bubble)
      }
      rafId = requestAnimationFrame(frame)
    }

    rafId = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(rafId)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerleave', onPointerLeave)
    }
  }, [items, width, height])

  return h('canvas', {
    ref: canvasRef,
    style: {
      position: 'absolute',
      inset: 0,
      width,
      height,
      display: 'block',
      zIndex: 40,
      cursor: 'grab',
    },
  })
}
