/**
 * Semantic design tokens & WCAG 2.1 contrast helpers (pure functions, no DOM/React deps).
 *
 * Light/dark semantic colors are chosen so that non-text strokes/borders meet >= 3:1
 * contrast and text labels meet >= 4.5:1 against typical DSH light/dark surfaces.
 */

export interface ThemePalette {
  surface: string
  branch: string
  manual: string
  awaitParent: string
  awaitChild: string
}

export const LIGHT_PALETTE: ThemePalette = {
  surface: '#ffffff',
  branch: '#6d28d9',
  manual: '#b45309',
  awaitParent: '#6d28d9',
  awaitChild: '#b45309',
}

export const DARK_PALETTE: ThemePalette = {
  surface: '#1a1c20',
  branch: '#a78bfa',
  manual: '#f59e0b',
  awaitParent: '#a78bfa',
  awaitChild: '#fbbf24',
}

/** Parse a #RRGGBB hex string into linear-ready normalized [r, g, b] in 0..1. */
function parseHex(hex: string): [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex
  if (clean.length !== 6) return [0, 0, 0]
  const n = Number.parseInt(clean, 16)
  if (!Number.isFinite(n)) return [0, 0, 0]
  return [((n >> 16) & 0xff) / 255, ((n >> 8) & 0xff) / 255, (n & 0xff) / 255]
}

function linearizeChannel(c: number): number {
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

/** Relative luminance per WCAG 2.1 (0 = black, 1 = white). */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHex(hex)
  return 0.2126 * linearizeChannel(r) + 0.7152 * linearizeChannel(g) + 0.0722 * linearizeChannel(b)
}

/** Contrast ratio between two #RRGGBB colors (1..21). */
export function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex)
  const l2 = relativeLuminance(bgHex)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

/** True when foreground/background contrast meets `minRatio` (3.0 for graphics, 4.5 for text). */
export function meetsContrast(fgHex: string, bgHex: string, minRatio: number): boolean {
  return contrastRatio(fgHex, bgHex) >= minRatio
}
