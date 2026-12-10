/**
 * Variable-height virtual scroll slice calculation & deterministic workspace accent
 * colors (pure functions, no React/DOM deps).
 */

export interface VirtualSlice {
  start: number
  end: number
  topPad: number
  bottomPad: number
  totalH: number
}

const BUCKET_ACCENTS = [
  '#2563eb',
  '#059669',
  '#d97706',
  '#7c3aed',
  '#db2777',
  '#0891b2',
] as const

/** Deterministic accent color for a workspace bucket (3px indicator bar in global view). */
export function bucketAccent(bucket: string): string {
  let hash = 2166136261
  for (let i = 0; i < bucket.length; i += 1) {
    hash ^= bucket.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return BUCKET_ACCENTS[(hash >>> 0) % BUCKET_ACCENTS.length]!
}

function prefixOffsets(heights: readonly number[]): number[] {
  const offsets = new Array<number>(heights.length + 1)
  offsets[0] = 0
  for (let i = 0; i < heights.length; i += 1) {
    offsets[i + 1] = offsets[i]! + Math.max(0, heights[i]!)
  }
  return offsets
}

function lowerBoundOffset(offsets: readonly number[], targetY: number): number {
  let lo = 0
  let hi = offsets.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (offsets[mid]! <= targetY) lo = mid
    else hi = mid - 1
  }
  return lo
}

/** Sum of item heights before `index` (clamped to `[0, heights.length]`). */
export function offsetOfIndex(heights: readonly number[], index: number): number {
  const limit = Math.max(0, Math.min(heights.length, index))
  let y = 0
  for (let i = 0; i < limit; i += 1) y += Math.max(0, heights[i]!)
  return y
}

/**
 * Compute visible [start, end) range and top/bottom spacer heights for a variable-height list.
 * `overscan` extends the rendered window above and below the viewport to reduce scroll flicker.
 */
export function computeVirtualSlice(
  heights: readonly number[],
  scrollTop: number,
  viewportH: number,
  overscan = 160,
): VirtualSlice {
  if (heights.length === 0) return { start: 0, end: 0, topPad: 0, bottomPad: 0, totalH: 0 }
  const offsets = prefixOffsets(heights)
  const totalH = offsets[heights.length]!
  const minY = Math.max(0, scrollTop - Math.max(0, overscan))
  const maxY = Math.min(totalH, Math.max(minY, scrollTop + Math.max(0, viewportH) + Math.max(0, overscan)))
  if (minY >= totalH) return { start: heights.length, end: heights.length, topPad: totalH, bottomPad: 0, totalH }

  const start = Math.min(heights.length - 1, lowerBoundOffset(offsets, minY))
  let end = Math.max(start + 1, lowerBoundOffset(offsets, maxY))
  if (end < heights.length && offsets[end]! < maxY) end += 1
  const topPad = offsets[start]!
  const bottomPad = Math.max(0, totalH - offsets[end]!)
  return { start, end, topPad, bottomPad, totalH }
}
