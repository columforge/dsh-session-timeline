/**
 * Gravity Pool (引力球池) — Crystal Cat's-Eye Glass Marbles & Tiered Metallic Chain Orbs.
 *
 * - Converts ALL sessions in the active scope into translucent crystal cat's-eye glass marbles
 *   with colored caustic light pools, internal glass swirls, and fixed studio reflections.
 * - Uses Position-Based Dynamics (PBD) + deduplicated O(N) spatial-hash collision grid +
 *   per-body sleep counters so even 1,000+ sessions pour in <0.7s and settle 100% motionless.
 * - Scroll-aware bidirectional entry (above falls down, below surges up, on-screen melts in place).
 * - Uniform bottom-edge gravity (GRAVITY_X = 0) + 4-tier iridescent metallic chain orbs.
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
  onScreen: boolean
  offscreenDir: 'none' | 'above' | 'below'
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
  onScreen: boolean
  enteredBottom: boolean
  asleep: boolean
  sleepFrames: number
  originX: number
  originY: number
  originW: number
  originH: number
  r: number
  delayMs: number
  x: number
  y: number
  prevX: number
  prevY: number
  vx: number
  vy: number
  angle: number
  rx: number
  ry: number
  morph: number
  localX: number
  localY: number
}

type MetalTier = 1 | 2 | 3 | 4

interface MetalSpec {
  tier: MetalTier
  coreTint: string
  midTint: string
  specTint: string
  rimWidth: number
  prismAlpha: number
  sheenAlpha: number
}

const METAL_TIERS: Record<MetalTier, MetalSpec> = {
  1: {
    tier: 1,
    coreTint: 'rgba(148, 163, 184, 0.22)',
    midTint: 'rgba(226, 232, 240, 0.34)',
    specTint: 'rgba(248, 250, 252, 0.80)',
    rimWidth: 1.5,
    prismAlpha: 0.48,
    sheenAlpha: 0.34,
  },
  2: {
    tier: 2,
    coreTint: 'rgba(217, 119, 6, 0.24)',
    midTint: 'rgba(253, 230, 138, 0.38)',
    specTint: 'rgba(254, 249, 195, 0.88)',
    rimWidth: 1.85,
    prismAlpha: 0.66,
    sheenAlpha: 0.44,
  },
  3: {
    tier: 3,
    coreTint: 'rgba(168, 85, 247, 0.22)',
    midTint: 'rgba(233, 213, 255, 0.42)',
    specTint: 'rgba(255, 255, 255, 0.94)',
    rimWidth: 2.15,
    prismAlpha: 0.82,
    sheenAlpha: 0.56,
  },
  4: {
    tier: 4,
    coreTint: 'rgba(15, 23, 42, 0.44)',
    midTint: 'rgba(129, 140, 248, 0.38)',
    specTint: 'rgba(255, 255, 255, 0.98)',
    rimWidth: 2.5,
    prismAlpha: 0.96,
    sheenAlpha: 0.68,
  },
}

const PRISM_STOPS = ['#0a84ff', '#5e5ce6', '#bf5af2', '#ff375f', '#ff9f0a', '#30d158', '#40c8e0', '#0a84ff'] as const

function metalTierForCount(count: number): MetalTier {
  if (count >= 8) return 4
  if (count >= 5) return 3
  if (count >= 3) return 2
  return 1
}

interface ChainBubble {
  chainId: string
  members: Ball[]
  tier: MetalTier
  cx: number
  cy: number
  prevX: number
  prevY: number
  vx: number
  vy: number
  angle: number
  outerR: number
  alpha: number
  readyMs: number
  fused: boolean
  asleep: boolean
  sleepFrames: number
}

const GRAVITY_Y = 1650
const MORPH_MS = 220
const REWIND_MS = 720
const AIR_DAMPING = 0.975
const FLOOR_FRICTION = 0.82
const SLEEP_SPEED = 18
const SLEEP_FRAMES_REQ = 10
const WAKE_SPEED = 95
const PAD = 10

function easeOutCubic(t: number): number {
  const k = 1 - Math.max(0, Math.min(1, t))
  return 1 - k * k * k
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  if (clean.length === 3) {
    return [
      parseInt(clean[0]! + clean[0]!, 16) || 100,
      parseInt(clean[1]! + clean[1]!, 16) || 150,
      parseInt(clean[2]! + clean[2]!, 16) || 240,
    ]
  }
  const n = parseInt(clean.slice(0, 6), 16)
  if (Number.isNaN(n)) return [59, 130, 246]
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function rgba([r, g, b]: [number, number, number], a: number): string {
  return `rgba(${r},${g},${b},${a})`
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

interface MarbleSpriteSet {
  caustic: HTMLCanvasElement
  causticHalf: number
  core: HTMLCanvasElement
  coreHalf: number
  specular: HTMLCanvasElement
  specHalf: number
}

function createMarbleSpriteSet(
  color: string,
  r: number,
  archived: boolean,
  dpr: number,
  specCache: Map<string, HTMLCanvasElement>,
): MarbleSpriteSet {
  const rgb = hexToRgb(color)
  const qR = Math.max(4, Math.round(r * 2) / 2)

  /* 1. Colored caustic light pool + contact shadow */
  const causticHalf = Math.ceil(qR * 1.9)
  const caustic = document.createElement('canvas')
  caustic.width = Math.round(causticHalf * 2 * dpr)
  caustic.height = Math.round(causticHalf * 2 * dpr)
  const cctx = caustic.getContext('2d')!
  cctx.scale(dpr, dpr)
  cctx.translate(causticHalf, causticHalf)

  const pool = cctx.createRadialGradient(qR * 0.28, qR * 0.56, qR * 0.08, qR * 0.26, qR * 0.54, qR * 1.35)
  pool.addColorStop(0, rgba(rgb, 0.52))
  pool.addColorStop(0.42, rgba(rgb, 0.24))
  pool.addColorStop(1, rgba(rgb, 0))
  cctx.fillStyle = pool
  cctx.beginPath()
  cctx.ellipse(qR * 0.26, qR * 0.54, qR * 1.25, qR * 0.78, 0.14, 0, Math.PI * 2)
  cctx.fill()

  const shadow = cctx.createRadialGradient(-qR * 0.05, qR * 0.44, qR * 0.05, 0, qR * 0.44, qR * 1.02)
  shadow.addColorStop(0, 'rgba(0, 0, 0, 0.58)')
  shadow.addColorStop(0.55, 'rgba(0, 0, 0, 0.22)')
  shadow.addColorStop(1, 'rgba(0, 0, 0, 0)')
  cctx.fillStyle = shadow
  cctx.beginPath()
  cctx.ellipse(0, qR * 0.44, qR * 0.96, qR * 0.62, 0, 0, Math.PI * 2)
  cctx.fill()

  /* 2. Crystal-clear glass sphere + 3D cat's-eye internal swirl */
  const coreHalf = Math.ceil(qR + 2)
  const core = document.createElement('canvas')
  core.width = Math.round(coreHalf * 2 * dpr)
  core.height = Math.round(coreHalf * 2 * dpr)
  const gctx = core.getContext('2d')!
  gctx.scale(dpr, dpr)
  gctx.translate(coreHalf, coreHalf)

  gctx.save()
  gctx.beginPath()
  gctx.arc(0, 0, qR, 0, Math.PI * 2)
  gctx.clip()

  const glass = gctx.createRadialGradient(-qR * 0.2, -qR * 0.2, qR * 0.08, 0, 0, qR)
  glass.addColorStop(0, rgba(rgb, 0.14))
  glass.addColorStop(0.55, rgba(rgb, 0.34))
  glass.addColorStop(0.84, rgba(rgb, 0.72))
  glass.addColorStop(1, 'rgba(4, 8, 18, 0.72)')
  gctx.fillStyle = glass
  gctx.fillRect(-qR, -qR, qR * 2, qR * 2)

  const swirlGrad = gctx.createLinearGradient(-qR * 0.85, -qR * 0.4, qR * 0.85, qR * 0.4)
  swirlGrad.addColorStop(0, rgba(rgb, 0.12))
  swirlGrad.addColorStop(0.35, rgba(rgb, 0.96))
  swirlGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.82)')
  swirlGrad.addColorStop(0.75, rgba(rgb, 0.92))
  swirlGrad.addColorStop(1, rgba(rgb, 0.1))
  gctx.fillStyle = swirlGrad
  gctx.beginPath()
  gctx.moveTo(-qR * 0.78, -qR * 0.18)
  gctx.bezierCurveTo(-qR * 0.18, -qR * 0.62, qR * 0.26, qR * 0.62, qR * 0.78, qR * 0.14)
  gctx.bezierCurveTo(qR * 0.24, qR * 0.22, -qR * 0.20, -qR * 0.18, -qR * 0.78, -qR * 0.18)
  gctx.closePath()
  gctx.fill()

  gctx.fillStyle = rgba(rgb, 0.58)
  gctx.beginPath()
  gctx.ellipse(qR * 0.06, -qR * 0.04, qR * 0.64, qR * 0.18, -0.45, 0, Math.PI * 2)
  gctx.fill()

  gctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
  gctx.beginPath()
  gctx.arc(-qR * 0.18, qR * 0.16, Math.max(0.9, qR * 0.08), 0, Math.PI * 2)
  gctx.fill()

  gctx.restore()

  /* 3. Shared fixed studio reflection & lower caustic bounce sprite */
  const specKey = `${qR}:${archived ? 1 : 0}`
  let specular = specCache.get(specKey)
  if (specular === undefined) {
    specular = document.createElement('canvas')
    specular.width = Math.round(coreHalf * 2 * dpr)
    specular.height = Math.round(coreHalf * 2 * dpr)
    const sctx = specular.getContext('2d')!
    sctx.scale(dpr, dpr)
    sctx.translate(coreHalf, coreHalf)

    const exitGlow = sctx.createRadialGradient(qR * 0.34, qR * 0.48, qR * 0.03, qR * 0.32, qR * 0.44, qR * 0.62)
    exitGlow.addColorStop(0, 'rgba(255, 255, 255, 0.72)')
    exitGlow.addColorStop(0.45, 'rgba(255, 255, 255, 0.22)')
    exitGlow.addColorStop(1, 'rgba(255, 255, 255, 0)')
    sctx.fillStyle = exitGlow
    sctx.beginPath()
    sctx.arc(0, 0, qR - 0.5, 0, Math.PI * 2)
    sctx.fill()

    const softbox = sctx.createLinearGradient(-qR * 0.6, -qR * 0.85, qR * 0.1, -qR * 0.1)
    softbox.addColorStop(0, 'rgba(255, 255, 255, 0.92)')
    softbox.addColorStop(0.65, 'rgba(255, 255, 255, 0.28)')
    softbox.addColorStop(1, 'rgba(255, 255, 255, 0)')
    sctx.fillStyle = softbox
    sctx.beginPath()
    sctx.ellipse(-qR * 0.28, -qR * 0.44, qR * 0.42, qR * 0.20, -0.55, 0, Math.PI * 2)
    sctx.fill()

    sctx.fillStyle = 'rgba(255, 255, 255, 0.98)'
    sctx.beginPath()
    sctx.arc(-qR * 0.38, -qR * 0.48, Math.max(1.1, qR * 0.14), 0, Math.PI * 2)
    sctx.fill()

    const rim = sctx.createLinearGradient(0, -qR, 0, qR)
    rim.addColorStop(0, archived ? 'rgba(255, 255, 255, 0.85)' : 'rgba(255, 255, 255, 0.66)')
    rim.addColorStop(0.5, 'rgba(255, 255, 255, 0.14)')
    rim.addColorStop(1, 'rgba(255, 255, 255, 0.42)')
    sctx.strokeStyle = rim
    sctx.lineWidth = archived ? 1.25 : 0.9
    if (archived) sctx.setLineDash([3, 2.5])
    sctx.beginPath()
    sctx.arc(0, 0, qR - 0.45, 0, Math.PI * 2)
    sctx.stroke()

    specCache.set(specKey, specular)
  }

  return { caustic, causticHalf, core, coreHalf, specular, specHalf: coreHalf }
}

function drawMorphingBar(ctx: CanvasRenderingContext2D, b: Ball, m: number): void {
  const w = b.originW + (b.r * 2 - b.originW) * m
  const hh = b.originH + (b.r * 2 - b.originH) * m
  const rad = 8 + (b.r - 8) * m
  const lx = b.x - w / 2
  const ly = b.y - hh / 2

  ctx.save()
  drawRoundedRect(ctx, lx, ly, w, hh, rad)
  ctx.fillStyle = b.color
  ctx.globalAlpha = 0.88 - 0.25 * m
  ctx.fill()

  ctx.globalAlpha = 1
  const rim = ctx.createLinearGradient(lx, ly, lx, ly + hh)
  rim.addColorStop(0, 'rgba(255, 255, 255, 0.55)')
  rim.addColorStop(1, 'rgba(255, 255, 255, 0.12)')
  ctx.strokeStyle = rim
  ctx.lineWidth = b.archived ? 1.2 : 0.85
  if (b.archived) ctx.setLineDash([4, 3])
  ctx.stroke()

  if (m < 0.42) {
    ctx.globalAlpha = 1 - m / 0.42
    ctx.fillStyle = '#ffffff'
    ctx.font = '500 11.5px -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif'
    ctx.textBaseline = 'middle'
    ctx.save()
    ctx.clip()
    ctx.fillText(b.title, lx + 10, b.y)
    ctx.restore()
  }
  ctx.restore()
}

function drawMarbleSprite(
  ctx: CanvasRenderingContext2D,
  b: Ball,
  sprites: MarbleSpriteSet,
  insideOrb = false,
): void {
  if (b.onScreen && b.morph < 0.98) {
    drawMorphingBar(ctx, b, Math.max(0, Math.min(1, b.morph)))
    return
  }
  if (!insideOrb) {
    ctx.drawImage(
      sprites.caustic,
      b.x - sprites.causticHalf,
      b.y - sprites.causticHalf,
      sprites.causticHalf * 2,
      sprites.causticHalf * 2,
    )
  }
  ctx.save()
  ctx.translate(b.x, b.y)
  ctx.rotate(b.angle)
  ctx.drawImage(
    sprites.core,
    -sprites.coreHalf,
    -sprites.coreHalf,
    sprites.coreHalf * 2,
    sprites.coreHalf * 2,
  )
  ctx.restore()
  ctx.drawImage(
    sprites.specular,
    b.x - sprites.specHalf,
    b.y - sprites.specHalf,
    sprites.specHalf * 2,
    sprites.specHalf * 2,
  )
}

function makePrismStroke(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  rot: number,
): CanvasGradient {
  const conic = (ctx as unknown as {
    createConicGradient?: (startAngle: number, x: number, y: number) => CanvasGradient
  }).createConicGradient
  if (typeof conic === 'function') {
    const g = conic.call(ctx, rot, cx, cy)
    for (let i = 0; i < PRISM_STOPS.length; i += 1) {
      g.addColorStop(i / (PRISM_STOPS.length - 1), PRISM_STOPS[i]!)
    }
    return g
  }
  const lg = ctx.createLinearGradient(
    cx + Math.cos(rot) * r,
    cy + Math.sin(rot) * r,
    cx - Math.cos(rot) * r,
    cy - Math.sin(rot) * r,
  )
  for (let i = 0; i < PRISM_STOPS.length; i += 1) {
    lg.addColorStop(i / (PRISM_STOPS.length - 1), PRISM_STOPS[i]!)
  }
  return lg
}

function drawChainOrbBack(ctx: CanvasRenderingContext2D, bubble: ChainBubble): void {
  if (bubble.alpha <= 0.02) return
  const r = bubble.outerR
  const spec = METAL_TIERS[bubble.tier]
  ctx.save()
  ctx.globalAlpha = bubble.alpha

  const sg = ctx.createRadialGradient(bubble.cx, bubble.cy + r * 0.46, r * 0.15, bubble.cx, bubble.cy + r * 0.46, r * 1.28)
  sg.addColorStop(0, 'rgba(0, 0, 0, 0.52)')
  sg.addColorStop(0.6, 'rgba(0, 0, 0, 0.18)')
  sg.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = sg
  ctx.beginPath()
  ctx.ellipse(bubble.cx, bubble.cy + r * 0.46, r * 1.14, r * 0.88, 0, 0, Math.PI * 2)
  ctx.fill()

  const cavity = ctx.createRadialGradient(bubble.cx, bubble.cy, r * 0.08, bubble.cx, bubble.cy, r)
  cavity.addColorStop(0, 'rgba(255, 255, 255, 0.05)')
  cavity.addColorStop(0.64, spec.coreTint)
  cavity.addColorStop(1, spec.midTint)
  ctx.fillStyle = cavity
  ctx.beginPath()
  ctx.arc(bubble.cx, bubble.cy, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function drawChainOrbFront(ctx: CanvasRenderingContext2D, bubble: ChainBubble, elapsedSec: number): void {
  if (bubble.alpha <= 0.02) return
  const r = bubble.outerR
  const spec = METAL_TIERS[bubble.tier]
  const rot = bubble.angle + elapsedSec * (0.45 + bubble.tier * 0.22)
  const prismGrad = makePrismStroke(ctx, bubble.cx, bubble.cy, r, rot)

  ctx.save()
  ctx.globalAlpha = bubble.alpha

  const fresnel = ctx.createRadialGradient(
    bubble.cx - r * 0.18,
    bubble.cy - r * 0.22,
    r * 0.12,
    bubble.cx,
    bubble.cy,
    r,
  )
  fresnel.addColorStop(0, 'rgba(255, 255, 255, 0.10)')
  fresnel.addColorStop(0.52, 'rgba(255, 255, 255, 0.02)')
  fresnel.addColorStop(0.76, spec.coreTint)
  fresnel.addColorStop(0.92, spec.midTint)
  fresnel.addColorStop(1, 'rgba(15, 23, 42, 0.34)')
  ctx.beginPath()
  ctx.arc(bubble.cx, bubble.cy, r, 0, Math.PI * 2)
  ctx.fillStyle = fresnel
  ctx.fill()

  ctx.save()
  ctx.beginPath()
  ctx.arc(bubble.cx, bubble.cy, r - 0.8, 0, Math.PI * 2)
  ctx.clip()

  ctx.save()
  ctx.translate(bubble.cx, bubble.cy)
  ctx.rotate(rot * 0.4)
  ctx.globalAlpha = bubble.alpha * spec.sheenAlpha
  const metalSweep = ctx.createLinearGradient(-r, -r * 0.4, r, r * 0.4)
  metalSweep.addColorStop(0, 'rgba(255,255,255,0)')
  metalSweep.addColorStop(0.28, spec.midTint)
  metalSweep.addColorStop(0.5, spec.specTint)
  metalSweep.addColorStop(0.72, spec.midTint)
  metalSweep.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.strokeStyle = metalSweep
  ctx.lineWidth = r * (0.14 + bubble.tier * 0.03)
  ctx.beginPath()
  ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()

  const domeLight = ctx.createLinearGradient(bubble.cx, bubble.cy - r, bubble.cx, bubble.cy - r * 0.08)
  domeLight.addColorStop(0, spec.specTint)
  domeLight.addColorStop(0.55, 'rgba(255, 255, 255, 0.12)')
  domeLight.addColorStop(1, 'rgba(255, 255, 255, 0)')
  ctx.fillStyle = domeLight
  ctx.beginPath()
  ctx.ellipse(bubble.cx - r * 0.06, bubble.cy - r * 0.56, r * 0.62, r * 0.28, -0.1, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  ctx.save()
  ctx.globalAlpha = bubble.alpha * spec.prismAlpha
  ctx.strokeStyle = prismGrad
  ctx.lineWidth = spec.rimWidth
  ctx.beginPath()
  ctx.arc(bubble.cx, bubble.cy, r - spec.rimWidth * 0.5, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()

  ctx.strokeStyle = spec.specTint
  ctx.globalAlpha = bubble.alpha * (0.48 + bubble.tier * 0.11)
  ctx.lineWidth = 0.9
  ctx.beginPath()
  ctx.arc(bubble.cx, bubble.cy, r - 2.3, Math.PI * 1.08, Math.PI * 1.72)
  ctx.stroke()

  if (bubble.tier >= 3) {
    ctx.globalAlpha = bubble.alpha * (bubble.tier === 4 ? 0.68 : 0.45)
    ctx.strokeStyle = prismGrad
    ctx.lineWidth = 1.0
    ctx.beginPath()
    ctx.arc(bubble.cx, bubble.cy, r - 4.0, Math.PI * 0.08, Math.PI * 0.46)
    ctx.stroke()
  }

  for (let p = 0; p < bubble.tier; p += 1) {
    const a = -Math.PI / 2 + (p - (bubble.tier - 1) / 2) * 0.22
    const px = bubble.cx + Math.cos(a) * (r - 3.6)
    const py = bubble.cy + Math.sin(a) * (r - 3.6)
    ctx.globalAlpha = bubble.alpha * 0.88
    ctx.fillStyle = spec.specTint
    ctx.beginPath()
    ctx.arc(px, py, 1.35, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.restore()
}

function packMemberOffsets(members: Ball[], outerR: number): void {
  const n = members.length
  const mr = members[0]!.r
  if (n === 2) {
    const d = mr + 0.6
    members[0]!.localX = -d
    members[0]!.localY = 0
    members[1]!.localX = d
    members[1]!.localY = 0
    return
  }
  const innerRing = Math.max(4, outerR - mr - 4.5)
  for (let i = 0; i < n; i += 1) {
    if (n >= 5 && i === 0) {
      members[i]!.localX = 0
      members[i]!.localY = 0
      continue
    }
    const ringCount = n >= 5 ? n - 1 : n
    const idx = n >= 5 ? i - 1 : i
    const angle = (idx / ringCount) * Math.PI * 2 - Math.PI / 2
    const rad = Math.min(innerRing, mr * (n <= 4 ? 1.16 : 1.56))
    members[i]!.localX = Math.cos(angle) * rad
    members[i]!.localY = Math.sin(angle) * rad
  }
}

function buildSimulation(
  items: readonly GravityOriginItem[],
  width: number,
  height: number,
): { balls: Ball[]; bubbles: ChainBubble[] } {
  const total = Math.max(1, items.length)
  const usableArea = Math.max(12000, width * height * 0.50)
  const baseR = Math.max(5.5, Math.min(16, Math.sqrt(usableArea / (total * Math.PI * 1.9))))
  const pourSpanMs = Math.min(680, total * 12)
  const stepDelay = total > 1 ? pourSpanMs / total : 0
  const spanX = Math.max(24, width - (PAD + baseR) * 2)

  const balls: Ball[] = []
  const byChain = new Map<string, Ball[]>()

  for (let i = 0; i < items.length; i += 1) {
    const it = items[i]!
    const isChainMember = it.chainId !== null && it.memberTotal > 1
    const r = isChainMember ? Math.max(4.5, baseR * (it.memberTotal > 5 ? 0.62 : 0.74)) : baseR
    const spawnW = isChainMember ? Math.max(20, Math.min(54, it.w / it.memberTotal)) : it.w
    const goldenFrac = ((i * 0.61803398875 + it.memberIndex * 0.19) % 1)
    const offscreenX = PAD + r + goldenFrac * spanX
    const ox = it.onScreen
      ? (isChainMember ? it.x + 8 + spawnW * it.memberIndex * 0.85 : it.x)
      : offscreenX
    const cx = it.onScreen ? ox + spawnW / 2 : ox

    let cy: number
    let vy: number
    let enteredBottom = true
    if (it.onScreen) {
      cy = it.y + it.h / 2
      vy = 0
    } else if (it.offscreenDir === 'below') {
      cy = height + r + 14 + (i % 4) * 8
      vy = -(640 + Math.min(340, height * 0.72) + (i % 5) * 44)
      enteredBottom = false
    } else {
      cy = -r - 14 - (i % 4) * 8
      vy = 180 + (i % 3) * 45
    }

    const vx = it.onScreen ? (((i % 5) - 2) * 10) : (((i % 7) - 3) * 16)
    const rewindTargetY = it.onScreen
      ? it.y
      : (it.offscreenDir === 'below' ? height + r * 2 + 24 : -r * 2 - 24)
    const delayMs = it.onScreen
      ? i * Math.min(12, stepDelay) + (isChainMember ? it.memberIndex * 32 : 0)
      : i * stepDelay + (isChainMember ? it.memberIndex * 28 : 0)

    const ball: Ball = {
      id: it.id,
      chainId: it.chainId,
      title: it.title,
      color: it.color,
      archived: it.archived,
      onScreen: it.onScreen,
      enteredBottom,
      asleep: false,
      sleepFrames: 0,
      originX: it.onScreen
        ? (isChainMember ? it.x + (it.w / it.memberTotal) * it.memberIndex : it.x)
        : cx - r,
      originY: rewindTargetY,
      originW: it.onScreen ? (isChainMember ? it.w / it.memberTotal : it.w) : r * 2,
      originH: it.onScreen ? it.h : r * 2,
      r,
      delayMs,
      x: cx,
      y: cy,
      prevX: cx,
      prevY: cy,
      vx,
      vy,
      angle: (i * 0.9) % (Math.PI * 2),
      rx: cx,
      ry: cy,
      morph: it.onScreen ? 0 : 1,
      localX: 0,
      localY: 0,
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
    const readyMs = Math.max(...members.map((m) => m.delayMs)) + 240
    const mr = members[0]!.r
    const outerR = Math.min(44, Math.max(mr * 2.15, Math.round(mr * (1.15 + Math.sqrt(members.length) * 0.76) + 5)))
    packMemberOffsets(members, outerR)
    bubbles.push({
      chainId,
      members,
      tier: metalTierForCount(members.length),
      cx: members[0]!.x,
      cy: members[0]!.y,
      prevX: members[0]!.x,
      prevY: members[0]!.y,
      vx: 0,
      vy: 0,
      angle: 0,
      outerR,
      alpha: 0,
      readyMs,
      fused: false,
      asleep: false,
      sleepFrames: 0,
    })
  }
  return { balls, bubbles }
}

interface Body {
  idx: number
  x: number
  y: number
  prevX: number
  prevY: number
  vx: number
  vy: number
  r: number
  enteredBottom: boolean
  asleep: boolean
  sleepFrames: number
  ball?: Ball
  bubble?: ChainBubble
}

function clampPositionToWalls(body: Body, W: number, H: number): void {
  if (body.x < PAD + body.r) body.x = PAD + body.r
  if (body.x > W - PAD - body.r) body.x = W - PAD - body.r
  if (!body.enteredBottom) {
    if (body.y <= H - PAD - body.r) body.enteredBottom = true
  } else if (body.y > H - PAD - body.r) {
    body.y = H - PAD - body.r
  }
  if (body.y < -body.r * 4) body.y = -body.r * 4
}

/** Pure Position-Based Dynamics (PBD) overlap solver: zero elastic feedback jitter. */
function resolvePositionPair(a: Body, b: Body): void {
  if (a.asleep && b.asleep) return
  const dx = b.x - a.x
  const dy = b.y - a.y
  const minD = a.r + b.r + 0.5
  const d2 = dx * dx + dy * dy
  if (d2 >= minD * minD) return
  const dist = Math.sqrt(d2) || 0.01
  const overlap = minD - dist
  const nx = dx / dist
  const ny = dy / dist

  /* Wake a sleeping body only on real impact or notable penetration */
  if (a.asleep && (overlap > 2.2 || Math.hypot(b.vx, b.vy) > WAKE_SPEED)) {
    a.asleep = false
    a.sleepFrames = 0
  }
  if (b.asleep && (overlap > 2.2 || Math.hypot(a.vx, a.vy) > WAKE_SPEED)) {
    b.asleep = false
    b.sleepFrames = 0
  }

  if (a.asleep && !b.asleep) {
    b.x += nx * overlap
    b.y += ny * overlap
  } else if (b.asleep && !a.asleep) {
    a.x -= nx * overlap
    a.y -= ny * overlap
  } else {
    const half = overlap * 0.5
    a.x -= nx * half
    a.y -= ny * half
    b.x += nx * half
    b.y += ny * half
  }
}

function solveGridPositions(bodies: Body[], W: number, H: number): void {
  let maxR = 12
  for (const b of bodies) if (b.r > maxR) maxR = b.r
  const cellSize = Math.max(16, maxR * 2.25)
  const cols = Math.max(1, Math.ceil(W / cellSize))
  const grid = new Map<number, Body[]>()

  for (const b of bodies) {
    const cx = Math.max(0, Math.min(cols - 1, Math.floor(b.x / cellSize)))
    const cy = Math.max(0, Math.floor(b.y / cellSize))
    const key = cy * cols + cx
    const bucket = grid.get(key)
    if (bucket === undefined) grid.set(key, [b])
    else bucket.push(b)
  }

  for (const b of bodies) {
    const cx = Math.max(0, Math.min(cols - 1, Math.floor(b.x / cellSize)))
    const cy = Math.max(0, Math.floor(b.y / cellSize))
    for (let oy = -1; oy <= 1; oy += 1) {
      for (let ox = -1; ox <= 1; ox += 1) {
        const nx = cx + ox
        const ny = cy + oy
        if (nx < 0 || nx >= cols || ny < 0) continue
        const list = grid.get(ny * cols + nx)
        if (list === undefined) continue
        for (const other of list) {
          if (other.idx > b.idx) resolvePositionPair(b, other)
        }
      }
    }
    clampPositionToWalls(b, W, H)
  }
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
  const fusedChainIds = new Set<string>()
  const attractingChainIds = new Set<string>()
  for (const bubble of bubbles) {
    if (bubble.fused) fusedChainIds.add(bubble.chainId)
    else if (elapsedMs >= bubble.readyMs) attractingChainIds.add(bubble.chainId)
  }

  const bodies: Body[] = []
  let awakeCount = 0

  for (const bubble of bubbles) {
    if (!bubble.fused) continue
    bubble.alpha = Math.min(1, bubble.alpha + dt * 3.4)
    if (pointer.active) {
      const pdx = bubble.cx - pointer.x
      const pdy = bubble.cy - pointer.y
      const pdist = Math.hypot(pdx, pdy)
      if (pdist > 1 && pdist < bubble.outerR + 40) {
        bubble.asleep = false
        bubble.sleepFrames = 0
        const push = (1 - pdist / (bubble.outerR + 40)) * 560 * dt
        bubble.vx += (pdx / pdist) * push
        bubble.vy += (pdy / pdist) * push
      }
    }
    bubble.prevX = bubble.cx
    bubble.prevY = bubble.cy
    if (!bubble.asleep) {
      awakeCount += 1
      bubble.vy += GRAVITY_Y * dt
      bubble.cx += bubble.vx * dt
      bubble.cy += bubble.vy * dt
    }
    bodies.push({
      idx: bodies.length,
      x: bubble.cx,
      y: bubble.cy,
      prevX: bubble.prevX,
      prevY: bubble.prevY,
      vx: bubble.vx,
      vy: bubble.vy,
      r: bubble.outerR,
      enteredBottom: true,
      asleep: bubble.asleep,
      sleepFrames: bubble.sleepFrames,
      bubble,
    })
  }

  for (const b of balls) {
    if (b.chainId !== null && fusedChainIds.has(b.chainId)) continue
    if (elapsedMs < b.delayMs) continue
    if (b.onScreen) b.morph = Math.min(1, (elapsedMs - b.delayMs) / MORPH_MS)
    if (b.morph < 0.25) continue
    if (pointer.active) {
      const pdx = b.x - pointer.x
      const pdy = b.y - pointer.y
      const pdist = Math.hypot(pdx, pdy)
      if (pdist > 1 && pdist < b.r + 36) {
        b.asleep = false
        b.sleepFrames = 0
        const push = (1 - pdist / (b.r + 36)) * 680 * dt
        b.vx += (pdx / pdist) * push
        b.vy += (pdy / pdist) * push
      }
    }
    b.prevX = b.x
    b.prevY = b.y
    if (!b.asleep) {
      awakeCount += 1
      b.vy += GRAVITY_Y * dt
      b.x += b.vx * dt
      b.y += b.vy * dt
    }
    if (b.chainId === null || !attractingChainIds.has(b.chainId)) {
      bodies.push({
        idx: bodies.length,
        x: b.x,
        y: b.y,
        prevX: b.prevX,
        prevY: b.prevY,
        vx: b.vx,
        vy: b.vy,
        r: b.r,
        enteredBottom: b.enteredBottom,
        asleep: b.asleep,
        sleepFrames: b.sleepFrames,
        ball: b,
      })
    }
  }

  for (const bubble of bubbles) {
    if (bubble.fused || elapsedMs < bubble.readyMs) continue
    awakeCount += 1
    let anchor = bubble.members[0]!
    for (const m of bubble.members) {
      if (m.y > anchor.y) anchor = m
    }
    const targetCx = Math.max(PAD + bubble.outerR, Math.min(W - PAD - bubble.outerR, anchor.x))
    const targetCy = Math.max(PAD + bubble.outerR, Math.min(H - PAD - bubble.outerR, anchor.y))
    let maxErr = 0
    for (const m of bubble.members) {
      m.asleep = false
      m.sleepFrames = 0
      const tx = targetCx + m.localX
      const ty = targetCy + m.localY
      const dx = tx - m.x
      const dy = ty - m.y
      const dist = Math.hypot(dx, dy)
      if (dist > maxErr) maxErr = dist
      const step = Math.min(1, dt * 11)
      m.x += dx * step
      m.y += dy * step
      m.vx *= 0.7
      m.vy *= 0.7
      m.enteredBottom = true
    }
    bubble.cx = targetCx
    bubble.cy = targetCy
    if (maxErr < bubble.outerR * 0.9) bubble.alpha = Math.min(1, bubble.alpha + dt * 3.4)
    if (maxErr < 4.5) {
      bubble.fused = true
      bubble.asleep = false
      bubble.sleepFrames = 0
      bubble.vx = 0
      bubble.vy = 0
    }
  }

  /* If every single body is already asleep, skip collision work completely */
  if (awakeCount === 0) return

  /* 5 PBD position iterations make tall marble stacks settle rock-solid */
  for (let iter = 0; iter < 5; iter += 1) {
    solveGridPositions(bodies, W, H)
  }

  /* Derive post-constraint velocities from actual displacement (PBD) & update sleep */
  for (const body of bodies) {
    if (!body.asleep) {
      let nvx = ((body.x - body.prevX) / dt) * AIR_DAMPING
      let nvy = ((body.y - body.prevY) / dt) * AIR_DAMPING
      if (body.y >= H - PAD - body.r - 0.8) nvx *= FLOOR_FRICTION
      const speed = Math.hypot(nvx, nvy)
      if (body.enteredBottom && speed < SLEEP_SPEED) {
        nvx *= 0.6
        nvy *= 0.6
        body.sleepFrames += 1
        if (body.sleepFrames >= SLEEP_FRAMES_REQ) {
          body.asleep = true
          nvx = 0
          nvy = 0
        }
      } else {
        body.sleepFrames = 0
      }
      body.vx = nvx
      body.vy = nvy
    }

    if (body.ball !== undefined) {
      const b = body.ball
      b.x = body.x
      b.y = body.y
      b.vx = body.vx
      b.vy = body.vy
      b.enteredBottom = body.enteredBottom
      b.asleep = body.asleep
      b.sleepFrames = body.sleepFrames
      if (!b.asleep && Math.abs(b.vx) > 4) b.angle += (b.vx * dt) / Math.max(6, b.r)
    } else if (body.bubble !== undefined) {
      const bubble = body.bubble
      bubble.cx = body.x
      bubble.cy = body.y
      bubble.vx = body.vx
      bubble.vy = body.vy
      bubble.asleep = body.asleep
      bubble.sleepFrames = body.sleepFrames
      if (!bubble.asleep && Math.abs(bubble.vx) > 4) bubble.angle += (bubble.vx * dt) / Math.max(12, bubble.outerR)
      const cos = Math.cos(bubble.angle)
      const sin = Math.sin(bubble.angle)
      for (const m of bubble.members) {
        m.x = bubble.cx + m.localX * cos - m.localY * sin
        m.y = bubble.cy + m.localX * sin + m.localY * cos
        m.angle = bubble.angle
        m.morph = 1
      }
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

    const { balls, bubbles } = buildSimulation(items, width, height)
    const specCache = new Map<string, HTMLCanvasElement>()
    const spriteCache = new Map<string, MarbleSpriteSet>()
    const spriteFor = (b: Ball): MarbleSpriteSet => {
      const key = `${b.color}:${Math.round(b.r * 2)}:${b.archived ? 1 : 0}`
      let set = spriteCache.get(key)
      if (set === undefined) {
        set = createMarbleSpriteSet(b.color, b.r, b.archived, dpr, specCache)
        spriteCache.set(key, set)
      }
      return set
    }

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

    const drawStageBackdrop = (): void => {
      const topGlow = ctx.createRadialGradient(width * 0.5, 0, 10, width * 0.5, 0, Math.max(width, height) * 0.85)
      topGlow.addColorStop(0, 'rgba(255, 255, 255, 0.055)')
      topGlow.addColorStop(1, 'rgba(255, 255, 255, 0)')
      ctx.fillStyle = topGlow
      ctx.fillRect(0, 0, width, height)

      const floorGrad = ctx.createLinearGradient(0, height - 48, 0, height)
      floorGrad.addColorStop(0, 'rgba(0, 0, 0, 0)')
      floorGrad.addColorStop(1, 'rgba(0, 0, 0, 0.32)')
      ctx.fillStyle = floorGrad
      ctx.fillRect(0, height - 48, width, 48)
    }

    const frame = (now: number): void => {
      const dt = Math.min(0.024, Math.max(0.004, (now - prevMs) / 1000))
      prevMs = now
      const elapsedSec = (now - startMs) / 1000
      ctx.clearRect(0, 0, width, height)
      drawStageBackdrop()

      if (rewindingRef.current) {
        if (!rewindSnapDone) {
          rewindSnapDone = true
          rewindStartRef.current = now
          for (const b of balls) { b.rx = b.x; b.ry = b.y }
        }
        const elapsed = now - (rewindStartRef.current ?? now)
        const globalT = Math.min(1, elapsed / REWIND_MS)
        for (const bubble of bubbles) {
          bubble.alpha = Math.max(0, bubble.alpha * (1 - Math.min(1, globalT * 3.4)))
        }
        const staggerStep = Math.min(6, 180 / Math.max(1, balls.length))
        for (let i = 0; i < balls.length; i += 1) {
          const b = balls[i]!
          const stagger = (balls.length - 1 - i) * staggerStep
          const localT = easeOutCubic(Math.max(0, (elapsed - stagger) / (REWIND_MS * 0.82)))
          const targetX = b.originX + b.originW / 2
          const targetY = b.originY + b.originH / 2
          const arcLift = Math.sin(localT * Math.PI) * 26
          b.x = b.rx + (targetX - b.rx) * localT
          b.y = b.ry + (targetY - b.ry) * localT - arcLift
          b.morph = b.onScreen ? 1 - Math.max(0, (localT - 0.60) / 0.40) : 1
        }
        for (const bubble of bubbles) drawChainOrbBack(ctx, bubble)
        for (const b of balls) drawMarbleSprite(ctx, b, spriteFor(b))
        for (const bubble of bubbles) drawChainOrbFront(ctx, bubble, elapsedSec)
        if (elapsed >= REWIND_MS + balls.length * staggerStep) {
          onCompleteRef.current()
          return
        }
      } else {
        const elapsedMs = now - startMs
        stepPhysics(balls, bubbles, elapsedMs, dt, width, height, pointer)
        const fusedSet = new Set(bubbles.filter((bb) => bb.fused).map((bb) => bb.chainId))
        for (const bubble of bubbles) drawChainOrbBack(ctx, bubble)
        for (const b of balls) {
          if (!b.onScreen && elapsedMs < b.delayMs) continue
          drawMarbleSprite(ctx, b, spriteFor(b), b.chainId !== null && fusedSet.has(b.chainId))
        }
        for (const bubble of bubbles) drawChainOrbFront(ctx, bubble, elapsedSec)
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
      borderRadius: 14,
      background: 'linear-gradient(180deg, rgba(255,255,255,0.045) 0%, rgba(148,163,184,0.03) 55%, rgba(0,0,0,0.08) 100%)',
      backdropFilter: 'blur(22px) saturate(180%)',
      WebkitBackdropFilter: 'blur(22px) saturate(180%)',
      boxShadow: 'inset 0 0.5px 0 rgba(255,255,255,0.32), inset 0 -1px 0 rgba(255,255,255,0.08), 0 8px 28px rgba(0,0,0,0.22)',
      border: '1px solid rgba(255,255,255,0.14)',
    },
  })
}
