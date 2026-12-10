/**
 * Scoped stylesheet injector for the session-timeline panel ([data-st-root]).
 *
 * Provides CSS rules that inline styles cannot express:
 * - :focus-visible keyboard focus rings (Apple HIG desktop focus discipline)
 * - prefers-reduced-motion / prefers-reduced-transparency overrides
 * - light/dark semantic color variables backed by tokens.ts
 * - minimum 24x24 interactive hit targets
 */
import { DARK_PALETTE, LIGHT_PALETTE } from '../geometry/tokens.js'

const STYLE_ATTR = 'data-st-timeline-style'

export const PANEL_CSS = `
[data-st-root] {
  --st-branch: ${LIGHT_PALETTE.branch};
  --st-manual: ${LIGHT_PALETTE.manual};
  --st-await-parent: ${LIGHT_PALETTE.awaitParent};
  --st-await-child: ${LIGHT_PALETTE.awaitChild};
  --st-surface-elevated: var(--dsw-alias-bg-layer-3, #ffffff);
  --st-focus-ring: var(--dsw-alias-state-business-primary, #2563eb);
}

@media (prefers-color-scheme: dark) {
  [data-st-root] {
    --st-branch: ${DARK_PALETTE.branch};
    --st-manual: ${DARK_PALETTE.manual};
    --st-await-parent: ${DARK_PALETTE.awaitParent};
    --st-await-child: ${DARK_PALETTE.awaitChild};
    --st-surface-elevated: var(--dsw-alias-bg-layer-3, ${DARK_PALETTE.surface});
  }
}

:is([data-theme="dark"], .dark, .theme-dark) [data-st-root] {
  --st-branch: ${DARK_PALETTE.branch};
  --st-manual: ${DARK_PALETTE.manual};
  --st-await-parent: ${DARK_PALETTE.awaitParent};
  --st-await-child: ${DARK_PALETTE.awaitChild};
  --st-surface-elevated: var(--dsw-alias-bg-layer-3, ${DARK_PALETTE.surface});
}

[data-st-root] :is(button, a, select, input, [tabindex], [role="button"]):focus-visible {
  outline: 2px solid var(--st-focus-ring);
  outline-offset: 2px;
}

[data-st-root] .st-hit-target {
  min-width: 24px;
  min-height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

[data-st-root] .st-feed-item {
  transition: background-color 120ms ease, border-color 120ms ease;
}

[data-st-root] .st-feed-item:hover {
  background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.08));
}

[data-st-root] .st-dag-node {
  transition: border-color 120ms ease, box-shadow 120ms ease;
}

[data-st-root] .st-dag-node:hover {
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.14);
}

@media (prefers-reduced-motion: reduce) {
  [data-st-root],
  [data-st-root] * {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}

@media (prefers-reduced-transparency: reduce) {
  [data-st-root] .st-elevated-surface {
    backdrop-filter: none !important;
    background: var(--st-surface-elevated) !important;
  }
}
`.trim()

let activeMounts = 0

/** Mount scoped panel styles into document.head; returns a disposer for ctx.effect. */
export function installPanelStyles(): () => void {
  if (typeof document === 'undefined' || document.head === null) return () => {}
  activeMounts += 1
  let el = document.head.querySelector('style[' + STYLE_ATTR + ']') as HTMLStyleElement | null
  if (el === null) {
    el = document.createElement('style')
    el.setAttribute(STYLE_ATTR, '1')
    el.textContent = PANEL_CSS
    document.head.appendChild(el)
  }
  let disposed = false
  return () => {
    if (disposed) return
    disposed = true
    activeMounts = Math.max(0, activeMounts - 1)
    if (activeMounts === 0) {
      const current = document.head.querySelector('style[' + STYLE_ATTR + ']')
      if (current !== null) current.remove()
    }
  }
}
