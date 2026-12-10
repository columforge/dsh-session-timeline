import test from 'node:test'
import assert from 'node:assert/strict'

import {
  MAX_FULL_SUBGRAPH_NODES,
  buildTurnBridge,
  computeSubgraphLayout,
  forkTurnOf,
  sliceFocusWindow,
  subgraphEdgePath,
} from '../lib/geometry/subgraph.js'

const snode = (id, createdAt, extra = {}) => ({ id, createdAt, ...extra })

test('computeSubgraphLayout：分层排布与零交叉贝塞尔路径', () => {
  const nodes = [snode('a', 100), snode('b', 200), snode('c', 300), snode('d', 400)]
  const edges = [{ from: 'a', to: 'b' }, { from: 'a', to: 'c' }, { from: 'b', to: 'd' }]
  const layout = computeSubgraphLayout(nodes, edges, [])

  assert.equal(layout.windowed, false)
  assert.equal(layout.hiddenCount, 0)
  assert.equal(layout.boxById.get('a').layer, 0)
  assert.equal(layout.boxById.get('b').layer, 1)
  assert.equal(layout.boxById.get('c').layer, 1)
  assert.equal(layout.boxById.get('d').layer, 2)
  assert.ok(layout.boxById.get('c').y > layout.boxById.get('b').y)

  const path = subgraphEdgePath(layout.boxById.get('a'), layout.boxById.get('d'), 0)
  assert.ok(path.startsWith('M '))
  assert.ok(path.includes(' C '))
})

test('超级链窗口裁剪：超过 15 节点时以 focusId 为中心截取 ±3 跳窗口', () => {
  const nodes = []
  const edges = []
  for (let i = 0; i < 25; i += 1) {
    nodes.push(snode('n' + i, 100 + i * 10))
    if (i > 0) edges.push({ from: 'n' + (i - 1), to: 'n' + i })
  }
  const sliced = sliceFocusWindow(nodes, edges, [], 'n12', MAX_FULL_SUBGRAPH_NODES, 3)
  assert.equal(sliced.windowed, true)
  assert.ok(sliced.nodes.length <= MAX_FULL_SUBGRAPH_NODES)
  assert.ok(sliced.nodes.some((n) => n.id === 'n12'))
  assert.ok(sliced.hiddenCount > 0)

  const layout = computeSubgraphLayout(nodes, edges, [], 'n12')
  assert.equal(layout.windowed, true)
  assert.ok(layout.innerW > 0 && layout.innerH > 0)
})

test('反向边与环边安全处理：不死循环且可生成反向路径', () => {
  const nodes = [snode('a', 100), snode('b', 200)]
  const layout = computeSubgraphLayout(nodes, [{ from: 'a', to: 'b' }], [{ from: 'b', to: 'a' }])
  const backPath = subgraphEdgePath(layout.boxById.get('b'), layout.boxById.get('a'), 1)
  assert.ok(backPath.startsWith('M '))
})

test('forkTurnOf：基于父会话 turnSeqs 精确二分映射分叉轮次', () => {
  const turnSeqs = [2, 10, 25, 40]
  assert.equal(forkTurnOf(turnSeqs, null), null)
  assert.equal(forkTurnOf(turnSeqs, 1), null)
  assert.equal(forkTurnOf(turnSeqs, 2), 1)
  assert.equal(forkTurnOf(turnSeqs, 18), 2)
  assert.equal(forkTurnOf(turnSeqs, 40), 4)
  assert.equal(forkTurnOf(turnSeqs, 99), 4)
})

test('buildTurnBridge：fork 精确映射 + 1:1 handoff 映射 + 多对多诚实降级', () => {
  const seqs = [2, 10, 25]
  const bridgeExact = buildTurnBridge(
    [{ turn: 2 }],
    seqs,
    [{ to: 'fork1' }, { to: 'ho1' }],
    [],
    (id) => (id === 'fork1' ? 12 : null),
  )
  assert.deepEqual(bridgeExact.exactLinks, [
    { turn: 2, targetId: 'fork1', kind: 'exact-fork' },
    { turn: 2, targetId: 'ho1', kind: 'exact-1to1' },
  ])
  assert.equal(bridgeExact.ambiguousTurns.size, 0)

  const bridgeAmbiguous = buildTurnBridge(
    [{ turn: 1 }, { turn: 3 }],
    seqs,
    [{ to: 'ho1' }, { to: 'ho2' }],
    [{ to: 'man1' }],
    () => null,
  )
  assert.equal(bridgeAmbiguous.exactLinks.length, 0)
  assert.deepEqual([...bridgeAmbiguous.ambiguousTurns], [1, 3])
  assert.deepEqual([...bridgeAmbiguous.ambiguousTargets], ['ho1', 'ho2', 'man1'])
})
