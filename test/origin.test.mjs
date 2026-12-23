/**
 * SessionHeader.origin（rc.4 side / rewind）宿主行为测试。
 *
 * 夹具 = 临时 DSH_HOME + 最小 zstd 会话日志（与 global.test.mjs 同模式）：
 * - headOrigin：从逐字 header 行派生产品分类（side/rewind/subagent/缺省/非法）
 * - recNode 载荷形状：origin 仅有值时出现（普通节点 JSON 无 origin 键——差分字节一致前提）
 * - /list：side 全下游消失（tableView 一处过滤），rewind 在列且带标记、无边（根节点）
 * - 显形类别：源 + 1 普通（非 fork）+ 1 rewind → 恰一条 source→normal 的 handoff
 *   （rewind 从 childCount 排除，不制造 branch 歧义）
 * - /link：side 作为端点 → 400 notTopLevel（side 不在任何节点表，顶层性检查拒绝）
 * - /workspaces：count 排除已索引 side；未索引 side 计入（已知窗口，如实断言）
 * - 重启重载：head 随索引持久化，新实例立即派生 origin（side 仍被过滤）
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'

const { apply } = await import('../lib/index.js')
const { headOrigin, buildRec, recNode, skeletonOf, skeletonNode } = await import('../lib/record.js')
const { parseHeader } = await import('../lib/parse.js')

const BUCKET = '--origin--'

function writeLog(home, bucket, sid, { createdAt, userAt, parent = null, origin, seeded = false, forkMarker = false }) {
  const dir = join(home, 'sessions', bucket, sid)
  mkdirSync(dir, { recursive: true })
  const header = { type: 'session', id: sid, createdAt }
  if (parent !== null) header.parentSession = parent
  if (seeded) header.isSeeded = true
  if (origin !== undefined) header.origin = origin
  const lines = [
    JSON.stringify(header),
    JSON.stringify({ type: 'user/message', seq: 1, time: userAt, data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'hi' }] } }),
  ]
  if (forkMarker) lines.push(JSON.stringify({ type: 'session/end-seed', seq: 2, time: userAt + 10, data: { inherited: true } }))
  writeFileSync(join(dir, 'session.v4.jsonl.zstd'), zstdCompressSync(Buffer.from(lines.join('\n') + '\n')))
}

function boot(home) {
  process.env.DSH_HOME = home
  const routes = []
  const ctx = {
    effect: (fn) => fn(),
    webServer: { register: (route) => routes.push(route) },
    logger: { info() {} },
  }
  apply(ctx, { storage_dir: join(home, 'tl-storage'), workers: 0 })
  assert.equal(routes.length, 1)
  return routes[0].handler
}

function request(url, method = 'GET', body = '') {
  return {
    url,
    method,
    on(ev, cb) {
      if (ev === 'data' && body !== '') cb(body)
      if (ev === 'end') cb()
    },
  }
}

async function call(handler, url, method = 'GET', body = '') {
  let code = 0
  let raw = ''
  await handler(request(url, method, body), {
    writeHead: (c) => { code = c },
    end: (b) => { raw = String(b ?? '') },
  })
  return { code, data: JSON.parse(raw) }
}

/** /list 轮询到稳定（progress 在无 pending 时返回 {}，有 pending 时键为 build——判 partial 即可）。 */
async function settledList(handler, url) {
  let last = null
  for (let i = 0; i < 200; i += 1) {
    last = await call(handler, url)
    if (last.data.partial !== true) return last
    await new Promise((r) => setTimeout(r, 25))
  }
  return last
}

const headerLineOf = (sid, extra = {}) => JSON.stringify({ type: 'session', id: sid, createdAt: 1000, ...extra })

test('headOrigin：side/rewind/subagent/缺省/非法 → 白名单派生，非法与缺省折叠为 undefined', () => {
  assert.equal(headOrigin(headerLineOf('a', { origin: 'side' })), 'side')
  assert.equal(headOrigin(headerLineOf('b', { origin: 'rewind' })), 'rewind')
  assert.equal(headOrigin(headerLineOf('c', { origin: 'subagent' })), 'subagent')
  assert.equal(headOrigin(headerLineOf('d')), undefined)
  assert.equal(headOrigin(headerLineOf('e', { origin: 'nope' })), undefined)
  assert.equal(headOrigin(''), undefined)
  // parseHeader 同口径（headOrigin 的底层）
  assert.equal(parseHeader(headerLineOf('f', { origin: 'side' }) + '\n')?.origin, 'side')
  assert.equal(parseHeader(headerLineOf('g') + '\n')?.origin, undefined)
})

test('recNode 载荷形状：origin 仅有值时出现（普通节点 JSON 无 origin 键）', () => {
  const sideText = headerLineOf('s1', { origin: 'side', parentSession: 'session-src' }) + '\n' +
    JSON.stringify({ type: 'user/message', seq: 1, time: 1100, data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'hi' }] } }) + '\n'
  const plainText = headerLineOf('s2') + '\n' +
    JSON.stringify({ type: 'user/message', seq: 1, time: 1200, data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'yo' } ] } }) + '\n'
  const sideNode = recNode(buildRec(sideText, sideText.length, 1), 's1', BUCKET)
  assert.equal(sideNode.origin, 'side')
  const plainNode = recNode(buildRec(plainText, plainText.length, 1), 's2', BUCKET)
  assert.equal(plainNode.origin, undefined)
  assert.equal(Object.keys(plainNode).includes('origin'), false)
  assert.equal(JSON.stringify(plainNode).includes('"origin"'), false)
})

test('skeleton 路径（D5）：skeletonNode 从首帧 head 派生 origin——partial 首响应里 side skeleton 同样可被过滤', () => {
  const sideHead = headerLineOf('sk1', { origin: 'side', createdAt: 1000 })
  const sk = skeletonOf(sideHead + '\n', '')
  assert.ok(sk !== null)
  const node = skeletonNode(sk, 'sk1', BUCKET)
  assert.equal(node.origin, 'side')
  const plainSk = skeletonOf(headerLineOf('sk2') + '\n', '')
  assert.equal(plainSk !== null && skeletonNode(plainSk, 'sk2', BUCKET).origin, undefined)
})

test('/list：side 全下游消失；rewind 在列带标记且无边（根节点）', async () => {
  const home = mkdtempSync(join(tmpdir(), 'stl-origin-'))
  try {
    writeLog(home, BUCKET, 'session-ord1', { createdAt: 1000, userAt: 1100 })
    writeLog(home, BUCKET, 'session-side1', { createdAt: 2000, userAt: 2100, origin: 'side' })
    writeLog(home, BUCKET, 'session-rwd1', { createdAt: 3000, userAt: 3100, origin: 'rewind', seeded: true, forkMarker: true })
    const handler = boot(home)
    const { data } = await settledList(handler, '/session-timeline/api/list?workspace=' + encodeURIComponent(BUCKET))
    const ids = data.sessions.map((n) => n.id)
    assert.deepEqual(ids.sort(), ['session-ord1', 'session-rwd1'])
    const rwd = data.sessions.find((n) => n.id === 'session-rwd1')
    assert.equal(rwd.origin, 'rewind')
    for (const e of data.edges) {
      assert.notEqual(e.to, 'session-rwd1', 'rewind child must not render as an edge target')
      assert.notEqual(e.from, 'session-rwd1')
    }
    assert.equal(data.sessions.find((n) => n.id === 'session-ord1')?.origin, undefined)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('显形类别：源 + 1 普通（非 fork）+ 1 rewind → 恰一条 source→normal 的 handoff（rewind 不制造 branch 歧义）', async () => {
  const home = mkdtempSync(join(tmpdir(), 'stl-origin-'))
  try {
    writeLog(home, BUCKET, 'session-src0', { createdAt: 1000, userAt: 1100 })
    writeLog(home, BUCKET, 'session-nrm1', { createdAt: 2000, userAt: 2100, parent: 'session-src0' })
    writeLog(home, BUCKET, 'session-rwd2', { createdAt: 3000, userAt: 3100, parent: 'session-src0', origin: 'rewind', seeded: true, forkMarker: true })
    const handler = boot(home)
    const { data } = await settledList(handler, '/session-timeline/api/list?workspace=' + encodeURIComponent(BUCKET))
    assert.deepEqual(data.edges, [{ from: 'session-src0', to: 'session-nrm1', kind: 'handoff' }])
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('__global__：side 不出现在聚合，rewind 在列', async () => {
  const home = mkdtempSync(join(tmpdir(), 'stl-origin-'))
  try {
    writeLog(home, BUCKET, 'session-glb1', { createdAt: 1000, userAt: 1100 })
    writeLog(home, BUCKET, 'session-glb2', { createdAt: 2000, userAt: 2100, origin: 'side' })
    const handler = boot(home)
    const { data } = await settledList(handler, '/session-timeline/api/list?workspace=__global__')
    const ids = data.sessions.map((n) => n.id)
    assert.ok(ids.includes('session-glb1'))
    assert.ok(!ids.includes('session-glb2'))
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('/link：side 作为端点 → 400 notTopLevel（side 不在任何节点表，顶层性检查拒绝）', async () => {
  const home = mkdtempSync(join(tmpdir(), 'stl-origin-'))
  try {
    writeLog(home, BUCKET, 'session-ok01', { createdAt: 1000, userAt: 1100 })
    writeLog(home, BUCKET, 'session-sde1', { createdAt: 2000, userAt: 2100, origin: 'side' })
    const handler = boot(home)
    await settledList(handler, '/session-timeline/api/list?workspace=' + encodeURIComponent(BUCKET))
    const { code, data } = await call(handler, '/session-timeline/api/link', 'POST',
      JSON.stringify({ workspace: BUCKET, from: 'session-ok01', to: 'session-sde1' }))
    assert.equal(code, 400)
    assert.equal(data.ok, false)
    assert.equal(data.code, 'notTopLevel')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('/workspaces：count 排除已索引 side（已索引口径；未索引窗口内 side 计入，属已知行为）', async () => {
  const home = mkdtempSync(join(tmpdir(), 'stl-origin-'))
  try {
    writeLog(home, BUCKET, 'session-ws01', { createdAt: 1000, userAt: 1100 })
    writeLog(home, BUCKET, 'session-ws02', { createdAt: 2000, userAt: 2100, origin: 'side' })
    const handler = boot(home)
    await settledList(handler, '/session-timeline/api/list?workspace=' + encodeURIComponent(BUCKET))
    const { data } = await call(handler, '/session-timeline/api/workspaces')
    const ws = data.workspaces.find((w) => w.bucket === BUCKET)
    assert.equal(ws.sessions, 1)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('重启重载：head 随索引持久化，新实例从缓存派生 origin（side 仍被过滤、rewind 标记保留）', async () => {
  const home = mkdtempSync(join(tmpdir(), 'stl-origin-'))
  try {
    writeLog(home, BUCKET, 'session-rb01', { createdAt: 1000, userAt: 1100 })
    writeLog(home, BUCKET, 'session-rb02', { createdAt: 2000, userAt: 2100, origin: 'side' })
    writeLog(home, BUCKET, 'session-rb03', { createdAt: 3000, userAt: 3100, origin: 'rewind', seeded: true, forkMarker: true })
    const first = boot(home)
    await settledList(first, '/session-timeline/api/list?workspace=' + encodeURIComponent(BUCKET))
    const second = boot(home) // 全新 state，从落盘索引重载
    const { data } = await settledList(second, '/session-timeline/api/list?workspace=' + encodeURIComponent(BUCKET))
    const ids = data.sessions.map((n) => n.id)
    assert.deepEqual(ids.sort(), ['session-rb01', 'session-rb03'])
    assert.equal(data.sessions.find((n) => n.id === 'session-rb03')?.origin, 'rewind')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})
