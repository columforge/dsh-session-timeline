/**
 * Shared client constants, types, primitives bindings, and formatting/DOM helpers
 * shared between the Macro Feed (index.ts) and Micro Subgraph View (micro-view.ts).
 */
const React = require('react') as typeof import('react')
import { dayKeyOf } from '../geometry/chains.js'
import { LIGHT_PALETTE } from '../geometry/tokens.js'
import type { Translate } from './locales.js'

export { dayKeyOf as fmtDate }

export { React }
export const h = React.createElement

export type ReactNode = import('react').ReactNode
export type FC<P> = import('react').FunctionComponent<P>

export interface MarkdownLabelsView {
  code: {
    copyLabel: string
    copiedLabel: string
    toolbarLabels: { codeLabel: string; wrapLabel: string; unwrapLabel: string }
  }
  footnotes: string
}

export const P = require('@deepseek-ai/dsh-client-ui-primitives') as {
  Button: FC<Record<string, unknown>>
  Tag: FC<{ tone?: string }>
  IconBranchOutlineRegular: FC<{ size?: number }>
  IconClockOutlineRegular?: FC<{ size?: number }>
  MarkdownText: FC<{ text: string; labels: MarkdownLabelsView; streaming?: boolean }>
}

/** Outline clock icon matching DSH's native SessionScheduleMark (IconClockOutlineRegular + SVG fallback). */
export function ClockIcon(props?: { title?: string }): ReactNode {
  const icon = P.IconClockOutlineRegular !== undefined
    ? h(P.IconClockOutlineRegular, { size: 14 })
    : h('svg', {
        width: 14,
        height: 14,
        viewBox: '0 0 16 16',
        fill: 'none',
        'aria-hidden': 'true',
      },
        h('circle', { cx: 8, cy: 8, r: 6.25, stroke: 'currentColor', strokeWidth: 1.35 }),
        h('path', { d: 'M8 4.6V8.1L10.4 9.6', stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      )
  return h('span', {
    title: props?.title,
    style: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      flex: '0 0 auto',
      color: DIM,
    },
  }, icon)
}

export const API_BASE = '/session-timeline/api'
export const FETCH_TIMEOUT_MS = 15000
export const GLOBAL_WORKSPACE = '__global__'

export const DIM = 'var(--dsw-alias-label-tertiary, rgba(128,128,128,0.85))'
export const ACCENT = 'var(--dsw-alias-state-business-primary, #3b82f6)'
export const BRANCH = 'var(--st-branch, ' + LIGHT_PALETTE.branch + ')'
export const MANUAL = 'var(--st-manual, ' + LIGHT_PALETTE.manual + ')'
export const FIRST_NUDGE = 'var(--st-await-parent, ' + LIGHT_PALETTE.awaitParent + ')'
export const LAST_NUDGE = 'var(--st-await-child, ' + LIGHT_PALETTE.awaitChild + ')'
export const AXIS = 'var(--dsw-alias-label-caption, rgba(200,200,200,0.9))'
export const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'

export type SNode = {
  id: string
  title: string | null
  createdAt: number
  logCreatedAt: number
  lastAt: number
  parent: string | null
  parentSource?: 'header' | 'inferred' | null
  forkMarkerSeq?: number | null
  seeded: boolean
  cwd: string | null
  bucket: string
  handoffFirst: boolean
  handoffUsed: boolean
  handoffHits: { seq: number; at: number; turn: number }[]
  archived?: boolean
  scheduled?: boolean
  origin?: 'subagent' | 'side' | 'rewind'
}
export type NEdge = { from: string; to: string; kind: 'handoff' | 'branch' }
export type MLink = { from: string; to: string; created_at: string }
export type Workspace = { bucket: string; cwd: string | null; sessions: number; newest: number }
export type Snapshot = {
  ok: boolean
  error?: string
  code?: string
  params?: Record<string, unknown>
  bucket?: string
  unreadable?: number
  sessions?: SNode[]
  edges?: NEdge[]
  manualLinks?: MLink[]
  partial?: boolean
  build?: { done: number; total: number }
}

export interface TurnView {
  user: string
  assistant: string
  at: number
  seq: number
  userClipped?: boolean
  assistantClipped?: boolean
  assistantReasoning?: boolean
}
export interface HandoffTurnView extends TurnView { turn: number }
export interface TurnsData {
  turns: number
  turnSeqs?: number[]
  first?: TurnView
  last?: TurnView
  handoffTurns?: HandoffTurnView[]
}

export interface OutlineTurn { turn: number; seq: number; prompt: string; response: string }
export interface ProjectionFace { getSnapshot: () => unknown; subscribe: (listener: () => void) => () => void }
export interface SessionBindingFace {
  session: {
    projections: { faceOf: (key: string) => ProjectionFace }
    loadThrough: (seq: number) => Promise<void>
  }
}
export interface SessionsFace { binding?: (id: string) => SessionBindingFace | undefined }
export interface ChatTargetSnapshot { navigation?: { items: () => readonly { turn: number; anchorKey: string }[] } }
export interface ConversationBindingFace {
  activate?: (view: string) => void
  target?: (view: 'chat') => Omit<ProjectionFace, 'getSnapshot'> & { getSnapshot: () => ChatTargetSnapshot | undefined }
}
export interface ConversationsFace { binding?: (id: string) => ConversationBindingFace | undefined }

export type Ctx = {
  slots: {
    inject: (slot: string, factory: () => unknown) => unknown
    register: (options: Record<string, unknown>, component: unknown) => unknown
  }
  sidebarRightTabs: { register: (definition: Record<string, unknown>) => unknown }
  uiWorkspace?: { openSession: (target: string) => void }
  locale?: { bind: (ns: string) => Translate; register: (ns: string, dicts: Record<string, Record<string, string>>) => unknown }
  get?: (key: string) => unknown
  effect: (fn: () => void, label?: string) => unknown
}

export function markdownLabelsOf(t: Translate): MarkdownLabelsView {
  return {
    code: {
      copyLabel: t('markdown.copy'),
      copiedLabel: t('markdown.copied'),
      toolbarLabels: {
        codeLabel: t('markdown.codeBlock'),
        wrapLabel: t('markdown.wrap'),
        unwrapLabel: t('markdown.unwrap'),
      },
    },
    footnotes: t('markdown.footnotes'),
  }
}

export function errorText(t: Translate, r: { code?: string; params?: Record<string, unknown>; error?: string }): string {
  if (typeof r.code === 'string' && r.code !== '') {
    const key = 'error.' + r.code
    const text = t(key, r.params)
    if (text !== key) return text
  }
  return r.error !== undefined && r.error !== '' ? r.error : t('error.opFailed')
}

export type LinkResult = { ok?: boolean; error?: string; duplicate?: boolean; code?: string; params?: Record<string, unknown> }

export function postLinkAction(action: 'link' | 'unlink', payload: Record<string, unknown>): Promise<LinkResult | null> {
  return fetch(API_BASE + '/' + action, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  })
    .then((r) => r.json() as Promise<LinkResult>)
    .catch(() => null)
}

export function pad2(n: number): string { return n < 10 ? '0' + String(n) : String(n) }

export function fmt(ms: number): string {
  const d = new Date(ms)
  return dayKeyOf(ms) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes())
}

export function shortId(id: string): string {
  return id.startsWith('session-') ? id.slice(8, 8 + 8) + '…' : id.slice(0, 8) + '…'
}

export function bucketTail(bucket: string, workspaces: Workspace[] | null): string {
  const w = (workspaces ?? []).find((x) => x.bucket === bucket)
  if (w !== undefined && w.cwd !== null && w.cwd !== '') return w.cwd.split('/').filter(Boolean).pop() ?? w.cwd
  return bucket.replaceAll('-', '/').split('/').filter(Boolean).pop() ?? bucket
}

function cssEscape(value: string): string {
  const escape = (globalThis as { CSS?: { escape?: (v: string) => string } }).CSS?.escape
  if (typeof escape === 'function') return escape(value)
  return value.replace(/["\\]/g, '\\$&')
}

export function findChatRow(sessionId: string, anchorKey: string): HTMLElement | null {
  const scopes: Element[] = []
  for (const el of Array.from(document.querySelectorAll('[data-conversation-session="' + cssEscape(sessionId) + '"] [data-conversation-scroll]'))) scopes.push(el)
  if (scopes.length === 0) for (const el of Array.from(document.querySelectorAll('[data-conversation-scroll]'))) scopes.push(el)
  for (const scope of scopes) {
    for (const el of Array.from(scope.querySelectorAll('[data-chat-node-key]'))) {
      if ((el as HTMLElement).dataset.chatNodeKey === anchorKey) return el as HTMLElement
    }
  }
  return null
}

export function scrollRowIntoView(row: HTMLElement): void {
  const scrollport = row.closest('[data-conversation-scroll]') as HTMLElement | null
  if (scrollport === null) { row.scrollIntoView({ block: 'center' }); return }
  const spRect = scrollport.getBoundingClientRect()
  const rowRect = row.getBoundingClientRect()
  scrollport.scrollTop = scrollport.scrollTop + (rowRect.top - spRect.top) - 12
}
