#!/usr/bin/env node
/**
 * Generate reproducible 2x Retina README screenshots (zh + en) using the real
 * compiled lib/client.js bundle against clean synthetic demo data (no personal logs).
 *
 * Outputs:
 *   docs/images/timeline-{overview,lineage,detail,lane-filter}.png
 *   docs/images/en/timeline-{overview,lineage,detail,lane-filter}.png
 *
 * Usage:
 *   node scripts/capture-screenshots.mjs
 *   node scripts/capture-screenshots.mjs --serve   # preview in your browser
 */
import http from 'node:http'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)))
const SERVE_ONLY = process.argv.includes('--serve')

function findDshCheckout() {
  const candidates = [
    process.env.DSH_CHECKOUT,
    join(homedir(), 'data', 'hermes', 'deepseek-harness'),
    join(homedir(), 'dsh-harness'),
    join(homedir(), 'dsh'),
    join(homedir(), '.dsh', 'dsh-harness'),
  ].filter(Boolean)
  for (const dir of candidates) {
    if (existsSync(join(dir, 'packages'))) return dir
  }
  throw new Error('Cannot locate DSH checkout; set DSH_CHECKOUT=/path/to/dsh-harness')
}

function findSystemBrowser() {
  const candidates = [
    process.env.PLAYWRIGHT_CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/microsoft-edge',
  ].filter(Boolean)
  for (const p of candidates) {
    if (existsSync(p)) return p
  }
  return undefined
}

function loadPlaywright(checkout) {
  const req = createRequire(import.meta.url)
  const pwBase = join(homedir(), '.local', 'share', 'pw', 'package.json')
  for (const pkg of ['playwright-core', 'playwright']) {
    for (const base of [ROOT, checkout]) {
      try {
        const r = createRequire(join(base, 'package.json'))
        return r(pkg)
      } catch { /* try next */ }
    }
    try { return req(pkg) } catch { /* fall through */ }
    if (existsSync(pwBase)) {
      try { return createRequire(pwBase)(pkg) } catch { /* fall through */ }
    }
  }
  throw new Error(
    'Playwright not found. Run once: mkdir -p ~/.local/share/pw && npm --prefix ~/.local/share/pw install playwright-core',
  )
}

function buildDemoData(lang) {
  const isZh = lang === 'zh'
  const day = 86_400_000
  const base = Date.UTC(2026, 11, 10, 10, 0, 0)
  const t = (daysAgo, hrs = 0) => base - daysAgo * day + hrs * 3_600_000

  const wsMain = '--workspace-alpha--'
  const wsDocs = '--workspace-docs--'
  const wsLab = '--workspace-lab--'

  const workspaces = [
    { bucket: wsMain, cwd: '/workspace/session-timeline', sessions: 9, newest: t(0) },
    { bucket: wsDocs, cwd: '/workspace/design-docs', sessions: 3, newest: t(1) },
    { bucket: wsLab, cwd: '/workspace/perf-bench', sessions: 2, newest: t(2) },
  ]

  const sessions = [
    // 4-node lineage chain (handoff + fork branch + manual link)
    {
      id: 'session-chain-root',
      title: isZh ? '重构右侧边栏时间线架构' : 'Redesign right-sidebar timeline architecture',
      createdAt: t(3, -2), logCreatedAt: t(3, -2), lastAt: t(3, 1),
      parent: null, parentSource: null, forkMarkerSeq: null, seeded: false,
      cwd: '/workspace/session-timeline', bucket: wsMain,
      handoffFirst: false, handoffUsed: true,
      handoffHits: [{ seq: 50, at: t(3, 1), turn: 5 }],
      archived: false,
    },
    {
      id: 'session-chain-fork',
      title: isZh ? '实验分支：±3 跳窗口裁剪方案' : 'Fork experiment: ±3-hop focus windowing',
      createdAt: t(2, -3), logCreatedAt: t(2, -3), lastAt: t(2, 0),
      parent: 'session-chain-root', parentSource: 'inferred', forkMarkerSeq: 32, seeded: true,
      cwd: '/workspace/session-timeline', bucket: wsMain,
      handoffFirst: false, handoffUsed: false, handoffHits: [],
      archived: false,
    },
    {
      id: 'session-chain-ho',
      title: isZh ? '交接实现 M2 宏观信息流与微子图' : 'Handoff: implement M2 macro feed & micro DAG',
      createdAt: t(1, -2), logCreatedAt: t(1, -2), lastAt: t(0, -1),
      parent: 'session-chain-root', parentSource: 'header', forkMarkerSeq: null, seeded: true,
      cwd: '/workspace/session-timeline', bucket: wsMain,
      handoffFirst: false, handoffUsed: true,
      handoffHits: [{ seq: 40, at: t(0, -1), turn: 4 }],
      archived: false,
    },
    {
      id: 'session-chain-manual',
      title: isZh ? '补齐无障碍键盘导航与对比度门禁' : 'Add keyboard navigation & WCAG contrast gates',
      createdAt: t(0, -1), logCreatedAt: t(0, -1), lastAt: t(0, 0),
      parent: null, parentSource: null, forkMarkerSeq: null, seeded: false,
      cwd: '/workspace/session-timeline', bucket: wsMain,
      handoffFirst: false, handoffUsed: false, handoffHits: [],
      archived: false,
    },
    // 2-node handoff chain
    {
      id: 'session-ho2-a',
      title: isZh ? '排查 zstd 尾帧增量解码性能' : 'Profile incremental zstd frame decoding',
      createdAt: t(4, -2), logCreatedAt: t(4, -2), lastAt: t(4, 1),
      parent: null, parentSource: null, forkMarkerSeq: null, seeded: false,
      cwd: '/workspace/session-timeline', bucket: wsMain,
      handoffFirst: false, handoffUsed: true,
      handoffHits: [{ seq: 24, at: t(4, 1), turn: 3 }],
      archived: false,
    },
    {
      id: 'session-ho2-b',
      title: isZh ? '落盘持久索引与 worker 线程池' : 'Persist bucket index & worker thread pool',
      createdAt: t(4, 2), logCreatedAt: t(4, 2), lastAt: t(3, -3),
      parent: 'session-ho2-a', parentSource: 'header', forkMarkerSeq: null, seeded: true,
      cwd: '/workspace/session-timeline', bucket: wsMain,
      handoffFirst: false, handoffUsed: false, handoffHits: [],
      archived: false,
    },
    // Standalone sessions spread across days for a rich heatmap
    {
      id: 'session-solo-1',
      title: isZh ? '核对 8 语种词典占位符一致性' : 'Audit 8-language locale placeholder parity',
      createdAt: t(1, -5), logCreatedAt: t(1, -5), lastAt: t(1, -4),
      parent: null, parentSource: null, forkMarkerSeq: null, seeded: false,
      cwd: '/workspace/session-timeline', bucket: wsMain,
      handoffFirst: false, handoffUsed: false, handoffHits: [],
      archived: false,
    },
    {
      id: 'session-solo-2',
      title: isZh ? 'CRAP 复杂度拆分与 dryer 去重检查' : 'Refactor CRAP hotspots & dryer dedup gate',
      createdAt: t(2, -5), logCreatedAt: t(2, -5), lastAt: t(2, -4),
      parent: null, parentSource: null, forkMarkerSeq: null, seeded: false,
      cwd: '/workspace/session-timeline', bucket: wsMain,
      handoffFirst: false, handoffUsed: true,
      handoffHits: [{ seq: 18, at: t(2, -4), turn: 2 }],
      archived: false,
    },
    {
      id: 'session-solo-3',
      title: isZh ? '旧版鱼骨路由回归测试归档' : 'Archive legacy fishbone routing regression tests',
      createdAt: t(6, -1), logCreatedAt: t(6, -1), lastAt: t(6, 0),
      parent: null, parentSource: null, forkMarkerSeq: null, seeded: false,
      cwd: '/workspace/session-timeline', bucket: wsMain,
      handoffFirst: false, handoffUsed: false, handoffHits: [],
      archived: true,
    },
    // Other workspaces (visible in __global__)
    {
      id: 'session-docs-1',
      title: isZh ? '编写 v0.2.0 中英文 README 与发布说明' : 'Draft v0.2.0 bilingual README & release notes',
      createdAt: t(1, -1), logCreatedAt: t(1, -1), lastAt: t(1, 0),
      parent: null, parentSource: null, forkMarkerSeq: null, seeded: false,
      cwd: '/workspace/design-docs', bucket: wsDocs,
      handoffFirst: false, handoffUsed: false, handoffHits: [],
      archived: false,
    },
    {
      id: 'session-docs-2',
      title: isZh ? 'Apple HIG 窄边栏交互规范走查' : 'Apple HIG narrow-sidebar interaction review',
      createdAt: t(5, -2), logCreatedAt: t(5, -2), lastAt: t(5, 0),
      parent: null, parentSource: null, forkMarkerSeq: null, seeded: false,
      cwd: '/workspace/design-docs', bucket: wsDocs,
      handoffFirst: false, handoffUsed: false, handoffHits: [],
      archived: false,
    },
    {
      id: 'session-lab-1',
      title: isZh ? '5000 节点虚拟列表切片基准测试' : '5,000-node virtual slice benchmark',
      createdAt: t(2, -1), logCreatedAt: t(2, -1), lastAt: t(2, 1),
      parent: null, parentSource: null, forkMarkerSeq: null, seeded: false,
      cwd: '/workspace/perf-bench', bucket: wsLab,
      handoffFirst: false, handoffUsed: false, handoffHits: [],
      archived: false,
    },
  ]

  const edges = [
    { from: 'session-chain-root', to: 'session-chain-fork', kind: 'branch' },
    { from: 'session-chain-root', to: 'session-chain-ho', kind: 'handoff' },
    { from: 'session-ho2-a', to: 'session-ho2-b', kind: 'handoff' },
  ]
  const manualLinks = [
    { from: 'session-chain-ho', to: 'session-chain-manual', created_at: '2026-12-10T09:00:00Z' },
  ]

  const rootTurns = {
    ok: true,
    turns: 5,
    turnSeqs: [10, 20, 30, 40, 50],
    first: {
      seq: 10, at: t(3, -2),
      user: isZh ? '梳理右栏窄屏下鱼骨图的核心痛点并给出重构方案。' : 'Analyze narrow-sidebar pain points of the fishbone view and propose a redesign.',
      assistant: isZh
        ? '**核心结论**：采用混合双模架构\n\n- 宏观层：可变高度虚拟信息流 + 24px 每日热力图\n- 微观层：≤220px 分层 DAG 子图 + 诚实轮次桥接'
        : '**Core decision**: Hybrid two-mode architecture\n\n- Macro: variable-height virtual feed + 24px daily heatmap\n- Micro: ≤220px layered DAG + honest turn-to-successor bridge',
    },
    last: {
      seq: 50, at: t(3, 1),
      user: isZh ? '/handoff 将 M2 实现任务与验收门禁交接给新会话。' : '/handoff Hand off M2 implementation and quality gates to a fresh session.',
      assistant: isZh
        ? '已生成交接摘要并列出 4 项验收标准：\n1. `computeVirtualSlice` 100% 覆盖\n2. 8 语种词典对齐\n3. `bash scripts/gate.sh` 全绿'
        : 'Handoff summary ready with 4 acceptance criteria:\n1. 100% coverage on `computeVirtualSlice`\n2. 8-language locale parity\n3. Green `bash scripts/gate.sh`',
    },
    handoffTurns: [
      {
        turn: 5, seq: 50, at: t(3, 1),
        user: isZh ? '/handoff 将 M2 实现任务与验收门禁交接给新会话。' : '/handoff Hand off M2 implementation and quality gates to a fresh session.',
        assistant: isZh
          ? '已生成交接摘要并列出 4 项验收标准：\n1. `computeVirtualSlice` 100% 覆盖\n2. 8 语种词典对齐\n3. `bash scripts/gate.sh` 全绿'
          : 'Handoff summary ready with 4 acceptance criteria:\n1. 100% coverage on `computeVirtualSlice`\n2. 8-language locale parity\n3. Green `bash scripts/gate.sh`',
      },
    ],
    byTurn: {
      3: {
        seq: 30, at: t(3, 0),
        user: isZh ? '超过 15 个节点的大型血缘链在子图里怎么避免拥挤？' : 'How should large chains (>15 nodes) stay readable in the micro DAG?',
        assistant: isZh
          ? '从当前焦点节点出发做双向 BFS，保留 **±3 跳邻域窗口**（上限 15 节点），顶部面包屑提示总节点数。'
          : 'Run undirected BFS from the focused node to keep a **±3-hop window** (capped at 15 nodes) and display the total count in the breadcrumb.',
      },
    },
  }

  return { wsMain, workspaces, sessions, edges, manualLinks, rootTurns }
}

function resolveCheckoutPkg(checkout, spec) {
  const pkgName = spec.split('/')[0]
  const bases = [
    join(checkout, 'package.json'),
    join(checkout, 'packages', 'client', 'runtime', 'package.json'),
    join(checkout, 'packages', 'client', 'ui-primitives', 'package.json'),
    join(checkout, 'packages', 'client', 'app', 'package.json'),
  ].filter((p) => existsSync(p))
  for (const base of bases) {
    try { return createRequire(base).resolve(spec) } catch { /* next */ }
  }
  const pnpmDir = join(checkout, 'node_modules', '.pnpm')
  if (existsSync(pnpmDir)) {
    const match = readdirSync(pnpmDir).find((d) => d.startsWith(pkgName + '@'))
    if (match) {
      const candidate = join(pnpmDir, match, 'node_modules', pkgName, 'package.json')
      if (existsSync(candidate)) return createRequire(candidate).resolve(spec)
    }
  }
  throw new Error(`Cannot resolve ${spec} inside DSH_CHECKOUT (${checkout})`)
}

function bundleHarness(checkout, workDir) {
  const reactPath = resolveCheckoutPkg(checkout, 'react')
  const reactDomClientPath = resolveCheckoutPkg(checkout, 'react-dom/client')
  const entry = join(workDir, 'harness.mjs')
  writeFileSync(entry, `
import React from ${JSON.stringify(reactPath)}
import { createRoot } from ${JSON.stringify(reactDomClientPath)}

const h = React.createElement

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
function simpleMd(text) {
  return escapeHtml(text)
    .replace(/\\*\\*(.+?)\\*\\*/g, '<strong>$1</strong>')
    .replace(/\`([^\`]+)\`/g, '<code style="background:rgba(255,255,255,0.08);padding:1px 4px;border-radius:4px;font-family:ui-monospace,monospace;font-size:11px">$1</code>')
    .replace(/\\n/g, '<br/>')
}

const Primitives = {
  Button: ({ children, style, className, onClick, disabled, title }) =>
    h('button', {
      type: 'button', title, disabled, onClick, className,
      style: {
        background: 'transparent', color: 'inherit', border: 'none',
        borderRadius: 6, padding: '2px 7px', fontSize: 12, cursor: disabled ? 'default' : 'pointer',
        opacity: disabled ? 0.45 : 1, ...style,
      },
    }, children),
  Tag: ({ children, tone }) =>
    h('span', {
      style: {
        display: 'inline-flex', alignItems: 'center', padding: '1px 6px',
        borderRadius: 999, fontSize: 10.5, fontWeight: 500,
        background: tone === 'info' ? 'rgba(59,130,246,0.18)' : 'rgba(148,163,184,0.16)',
        color: tone === 'info' ? '#60a5fa' : '#cbd5e1',
      },
    }, children),
  IconBranchOutlineRegular: () => h('span', null, '⑂'),
  MarkdownText: ({ text }) => h('div', { dangerouslySetInnerHTML: { __html: simpleMd(text) } }),
}

let pluginExports = null
window.__ModuleLoader__ = {
  load({ factory }) {
    pluginExports = factory((id) => {
      if (id === 'react') return React
      if (id === '@deepseek-ai/dsh-client-ui-primitives') return Primitives
      throw new Error('Unexpected require: ' + id)
    })
  },
}

window.__mountTimeline = function mountTimeline(lang, fullShell) {
  const isZh = lang === 'zh'
  const dicts = {}
  const interpolate = (tpl, params) =>
    params ? tpl.replace(/\\{(\\w+)\\}/g, (m, k) => (k in params ? String(params[k]) : m)) : tpl

  let PanelComp = null
  let TitleComp = null
  const ctx = {
    effect(fn) { fn(); return () => {} },
    locale: {
      register(ns, d) { dicts[ns] = d; return () => {} },
      bind(ns) {
        return (key, params) => {
          const table = (dicts[ns] && (dicts[ns][lang] || dicts[ns].en || dicts[ns].zh)) || {}
          return interpolate(table[key] ?? key, params)
        }
      },
    },
    uiWorkspace: { openSession() {} },
    sidebarRightTabs: { register() { return () => {} } },
    slots: {
      register(opts, comp) {
        if (opts.name === 'sidebar.right.pane.tab') PanelComp = comp
        if (opts.name === 'sidebar.right.pane.tab.title') TitleComp = comp
        return () => {}
      },
      inject(_slot, factory) { return factory() },
    },
  }
  pluginExports.apply(ctx)
  const t = ctx.locale.bind('sessionTimeline')
  const rightPane = h('div', {
    style: {
      display: 'flex', flexDirection: 'column', height: '100%',
      width: fullShell ? 560 : '100%', flex: fullShell ? '0 0 560px' : '1 1 auto',
      background: '#141519', color: '#e5e7eb',
      borderLeft: fullShell ? '1px solid rgba(148,163,184,0.18)' : 'none',
    },
  },
    h('div', {
      style: {
        height: 36, padding: '0 12px', display: 'flex', alignItems: 'center', gap: 8,
        borderBottom: '1px solid rgba(148,163,184,0.18)', fontSize: 12.5, fontWeight: 500,
        background: '#191b20',
      },
    },
      h('span', {
        style: {
          padding: '4px 10px', borderRadius: 6, background: 'rgba(148,163,184,0.14)',
          color: '#f8fafc', fontSize: 12,
        },
      }, TitleComp ? h(TitleComp, { sessionId: 'session-chain-ho', t }) : 'Session Timeline'),
    ),
    h('div', { style: { flex: '1 1 auto', minHeight: 0 } },
      PanelComp ? h(PanelComp, { sessionId: 'session-chain-ho', t }) : null,
    ),
  )

  const root = createRoot(document.getElementById('app'))
  if (!fullShell) {
    root.render(h('div', { style: { display: 'flex', height: '100vh', background: '#141519' } }, rightPane))
    return
  }

  const sidebarItems = isZh
    ? ['交接实现 M2 宏观信息流与微子图', '重构右侧边栏时间线架构', '实验分支：±3 跳窗口裁剪方案', '补齐无障碍键盘导航与对比度门禁', '排查 zstd 尾帧增量解码性能', '核对 8 语种词典占位符一致性']
    : ['Handoff: implement M2 macro feed & micro DAG', 'Redesign right-sidebar timeline architecture', 'Fork experiment: ±3-hop focus windowing', 'Add keyboard navigation & WCAG contrast gates', 'Profile incremental zstd frame decoding', 'Audit 8-language locale placeholder parity']

  root.render(
    h('div', { style: { display: 'flex', height: '100vh', background: '#141519', color: '#e5e7eb' } },
      // Left DSH workspace sidebar
      h('div', {
        style: {
          width: 220, flex: '0 0 220px', background: '#17191e',
          borderRight: '1px solid rgba(148,163,184,0.18)', padding: '12px 10px',
          display: 'flex', flexDirection: 'column', gap: 10, boxSizing: 'border-box',
        },
      },
        h('div', { style: { fontSize: 13, fontWeight: 600, color: '#f8fafc', padding: '0 4px' } }, 'DeepSeek Harness'),
        h('div', {
          style: {
            textAlign: 'center', padding: '6px 0', borderRadius: 8, fontSize: 12,
            background: 'rgba(148,163,184,0.12)', border: '1px solid rgba(148,163,184,0.2)',
          },
        }, isZh ? '+ 新会话' : '+ New Session'),
        h('div', { style: { fontSize: 11, color: 'rgba(148,163,184,0.75)', padding: '4px 4px 0' } }, 'session-timeline'),
        ...sidebarItems.map((title, idx) => h('div', {
          key: title,
          style: {
            fontSize: 12, padding: '6px 8px', borderRadius: 6,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            background: idx === 0 ? 'rgba(59,130,246,0.16)' : 'transparent',
            color: idx === 0 ? '#f8fafc' : '#cbd5e1',
          },
        }, title)),
      ),
      // Center DSH conversation pane
      h('div', {
        style: {
          flex: '1 1 auto', minWidth: 0, display: 'flex', flexDirection: 'column',
          background: '#111317', padding: '14px 20px', gap: 14, boxSizing: 'border-box',
        },
      },
        h('div', { style: { fontSize: 14, fontWeight: 600, color: '#f8fafc', borderBottom: '1px solid rgba(148,163,184,0.16)', paddingBottom: 10 } },
          sidebarItems[0],
        ),
        h('div', {
          style: {
            alignSelf: 'flex-end', maxWidth: '82%', padding: '10px 14px', borderRadius: 10,
            background: 'rgba(59,130,246,0.16)', fontSize: 13, lineHeight: 1.55,
          },
        }, isZh
          ? '请基于 M1 的血缘聚簇与子图引擎，完成宏观混合信息流与微观子图视图，并通过 CRAP 与 dryer 门禁。'
          : 'Implement the Macro Mixed Feed and Micro Subgraph View on top of the M1 engines and pass both CRAP and dryer gates.'),
        h('div', { style: { fontSize: 13, lineHeight: 1.65, color: '#d1d5db', display: 'flex', flexDirection: 'column', gap: 10 } },
          h('div', { style: { fontWeight: 600, color: '#f8fafc' } }, isZh ? '已完成混合双模架构实现：' : 'Completed the hybrid two-mode architecture:'),
          h('div', null, isZh
            ? '1. 宏观层：O(V+E) 并查集血缘聚簇 + 可变高度虚拟滚动 + 顶部 24px 每日活动热力图时间轴。'
            : '1. Macro layer: O(V+E) union-find clustering + variable-height virtual scrolling + 24px daily heatmap scrubber.'),
          h('div', null, isZh
            ? '2. 微观层：≤220px 分层 DAG 子图、贝塞尔连线、±3 跳焦点窗口与诚实轮次⇄后继双向桥接。'
            : '2. Micro layer: ≤220px layered DAG, Bezier edges, ±3-hop focus windowing, and honest turn-to-successor bridging.'),
          h('div', null, isZh
            ? '3. 质量门禁：全量单测、CRAP < 10、dryer < 0.82 与 8 语种词典对齐全部通过。'
            : '3. Quality gates: all unit tests, CRAP < 10, dryer < 0.82, and 8-language locale parity passed.'),
        ),
        h('div', {
          style: {
            marginTop: 'auto', padding: '10px 14px', borderRadius: 10, fontSize: 12.5,
            color: 'rgba(148,163,184,0.75)', background: '#17191e',
            border: '1px solid rgba(148,163,184,0.2)',
          },
        }, isZh ? '发送消息或键入 / 调用命令…' : 'Send a message or type / for commands…'),
      ),
      rightPane,
    ),
  )
}
`)
  const outDir = join(workDir, 'out')
  const configPath = join(workDir, 'tsdown.config.mjs')
  writeFileSync(configPath, `export default {
  entry: { harness: ${JSON.stringify(entry)} },
  outDir: ${JSON.stringify(outDir)},
  format: 'iife',
  platform: 'browser',
  dts: false,
  clean: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  deps: { alwaysBundle: () => true },
}\n`)
  const tsdown = join(checkout, 'node_modules', '.bin', 'tsdown')
  execFileSync(tsdown, ['-c', configPath], {
    cwd: checkout,
    stdio: 'pipe',
    env: { ...process.env, NODE_ENV: 'production' },
  })
  const jsFile = readdirSync(outDir).find((f) => f.endsWith('.js'))
  if (!jsFile) throw new Error('tsdown produced no JS bundle in ' + outDir)
  return readFileSync(join(outDir, jsFile), 'utf8')
}

function startServer(harnessJs, clientJs) {
  const demoByLang = { zh: buildDemoData('zh'), en: buildDemoData('en') }
  let activeLang = 'zh'

  const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    if (url.pathname === '/') {
      activeLang = url.searchParams.get('lang') === 'en' ? 'en' : 'zh'
      const fullShell = url.searchParams.get('shell') === 'full'
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end(`<!doctype html>
<html data-theme="dark">
<head>
<meta charset="utf-8" />
<style>
  html, body, #app { margin: 0; padding: 0; height: 100%; overflow: hidden; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    background: #141519; color: #e5e7eb;
    --dsw-alias-bg-layer-2: #1f2229;
    --dsw-alias-bg-layer-3: #22252d;
    --dsw-alias-border-l2: rgba(148, 163, 184, 0.24);
    --dsw-alias-label-tertiary: rgba(148, 163, 184, 0.85);
    --dsw-alias-label-caption: rgba(203, 213, 225, 0.9);
    --dsw-alias-state-business-primary: #3b82f6;
    --dsw-alias-state-idle-primary: rgba(148, 163, 184, 0.22);
    --dsw-alias-interactive-bg-hover: rgba(148, 163, 184, 0.08);
  }
</style>
</head>
<body>
  <div id="app"></div>
  <script src="/harness.js"></script>
  <script src="/client.js"></script>
  <script>window.__mountTimeline(${JSON.stringify(activeLang)}, ${JSON.stringify(fullShell)});</script>
</body>
</html>`)
      return
    }
    if (url.pathname === '/harness.js') {
      res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8' })
      res.end(harnessJs)
      return
    }
    if (url.pathname === '/client.js') {
      res.writeHead(200, { 'content-type': 'application/javascript; charset=utf-8' })
      res.end(clientJs)
      return
    }
    const demo = demoByLang[activeLang]
    if (url.pathname === '/session-timeline/api/workspaces') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true, workspaces: demo.workspaces }))
      return
    }
    if (url.pathname === '/session-timeline/api/list') {
      const ws = url.searchParams.get('workspace')
      const isGlobal = ws === '__global__'
      const sessions = isGlobal ? demo.sessions : demo.sessions.filter((s) => s.bucket === (ws || demo.wsMain))
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({
        ok: true,
        bucket: ws || demo.wsMain,
        sessions,
        edges: demo.edges,
        manualLinks: demo.manualLinks,
      }))
      return
    }
    if (url.pathname === '/session-timeline/api/turns') {
      const turnParam = url.searchParams.get('turn')
      res.writeHead(200, { 'content-type': 'application/json' })
      if (turnParam) {
        const tn = Number(turnParam)
        const data = demo.rootTurns.byTurn[tn] || demo.rootTurns.first
        res.end(JSON.stringify({ ok: true, data }))
      } else {
        res.end(JSON.stringify(demo.rootTurns))
      }
      return
    }
    res.writeHead(404)
    res.end('Not found')
  })

  return new Promise((resolve) => {
    server.listen(SERVE_ONLY ? 4173 : 0, '127.0.0.1', () => {
      const addr = server.address()
      resolve({ server, port: addr.port })
    })
  })
}

async function captureLocale(browser, port, lang, outDir) {
  mkdirSync(outDir, { recursive: true })
  // 1. Overview: Full DSH 3-column desktop view (left sidebar + center chat + right timeline panel)
  const fullCtx = await browser.newContext({
    viewport: { width: 1360, height: 800 },
    deviceScaleFactor: 2,
    colorScheme: 'dark',
  })
  const fullPage = await fullCtx.newPage()
  fullPage.on('pageerror', (err) => console.error(`[pageerror:${lang}]`, err.message))
  await fullPage.goto(`http://127.0.0.1:${port}/?lang=${lang}&shell=full`, { waitUntil: 'networkidle' })
  await fullPage.waitForSelector('[data-feed-id="session-chain-root"]')
  await fullPage.waitForTimeout(250)
  await fullPage.screenshot({ path: join(outDir, 'timeline-overview.png') })
  await fullCtx.close()

  // 2–4. Focused right-sidebar shots (580px wide so 3-column DAG & right-aligned filter popover fit cleanly)
  const ctx = await browser.newContext({
    viewport: { width: 580, height: 740 },
    deviceScaleFactor: 2,
    colorScheme: 'dark',
  })
  const page = await ctx.newPage()
  page.on('pageerror', (err) => console.error(`[pageerror:${lang}]`, err.message))
  page.on('console', (m) => { if (m.type() === 'error') console.error(`[console:${lang}]`, m.text()) })
  await page.goto(`http://127.0.0.1:${port}/?lang=${lang}`, { waitUntil: 'networkidle' })
  await page.waitForSelector('[data-feed-id="session-chain-root"]')
  await page.waitForTimeout(250)

  // 2. Lineage: Drill into 4-node chain -> select root -> click turn 3 (exact fork bridge)
  await page.click('[data-feed-id="session-chain-root"]')
  await page.waitForSelector('.st-dag-node')
  await page.locator('.st-dag-node').first().click()
  await page.waitForTimeout(250)
  await page.locator('button.st-hit-target', { hasText: /^3$/ }).click()
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(outDir, 'timeline-lineage.png') })

  // 3. Detail: Click turn 5 (handoff turn with Markdown dialog & Locate button)
  await page.locator('button.st-hit-target', { hasText: /^5$/ }).click()
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(outDir, 'timeline-detail.png') })

  // 4. All workspaces + filter popover
  await page.keyboard.press('Escape')
  await page.waitForSelector('[data-feed-id="session-chain-root"]')
  await page.locator('select').first().selectOption('__global__')
  await page.waitForTimeout(250)
  const filterBtn = page.locator('button.st-hit-target').first()
  await filterBtn.click()
  await page.waitForTimeout(200)
  await page.screenshot({ path: join(outDir, 'timeline-lane-filter.png') })

  await ctx.close()
}

async function main() {
  const clientPath = join(ROOT, 'lib', 'client.js')
  if (!existsSync(clientPath)) {
    throw new Error('lib/client.js not found; run `npm run build` first.')
  }
  const checkout = findDshCheckout()
  const workDir = mkdtempSync(join(tmpdir(), 'st-shots-'))
  try {
    const harnessJs = bundleHarness(checkout, workDir)
    const clientJs = readFileSync(clientPath, 'utf8')
    const { server, port } = await startServer(harnessJs, clientJs)
    if (SERVE_ONLY) {
      console.log(`Preview ready:\n  zh: http://127.0.0.1:${port}/?lang=zh\n  en: http://127.0.0.1:${port}/?lang=en`)
      return
    }
    const { chromium } = loadPlaywright(checkout)
    const executablePath = findSystemBrowser()
    const browser = await chromium.launch(executablePath ? { executablePath } : {})
    try {
      await captureLocale(browser, port, 'zh', join(ROOT, 'docs', 'images'))
      await captureLocale(browser, port, 'en', join(ROOT, 'docs', 'images', 'en'))
      console.log('Captured 8 screenshots (zh + en) into docs/images/')
    } finally {
      await browser.close()
      server.close()
    }
  } finally {
    if (!SERVE_ONLY) rmSync(workDir, { recursive: true, force: true })
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
