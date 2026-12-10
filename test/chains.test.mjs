import test from 'node:test'
import assert from 'node:assert/strict'

import { buildChainFeed, dayKeyOf } from '../lib/geometry/chains.js'

const node = (id, createdAt, lastAt = createdAt, extra = {}) => ({
  id,
  createdAt,
  lastAt,
  bucket: 'b1',
  ...extra,
})

test('连通分量聚类：原生边与手动边合并聚合，孤立会话各自成组', () => {
  const nodes = [
    node('a', 1000, 1200, { handoffFirst: true }),
    node('b', 1500, 1800, { handoffUsed: true }),
    node('c', 2000, 2500),
    node('solo', 3000, 3000),
  ]
  const edges = [{ from: 'a', to: 'b' }, { from: 'a', to: 'missing' }]
  const links = [{ from: 'b', to: 'c' }, { from: 'solo', to: 'solo' }]
  const feed = buildChainFeed(nodes, edges, links, 'lastAt', true)

  assert.equal(feed.items.length, 2)
  assert.equal(feed.items[0].id, 'solo')
  assert.equal(feed.items[0].isChain, false)

  const chain = feed.chainById.get('a')
  assert.ok(chain)
  assert.equal(chain.isChain, true)
  assert.deepEqual(chain.nodes.map((n) => n.id), ['a', 'b', 'c'])
  assert.equal(chain.head.id, 'a')
  assert.equal(chain.tail.id, 'c')
  assert.equal(chain.awaitParent, true)
  assert.equal(chain.awaitChild, false)
  assert.equal(feed.chainOfNode.get('c'), 'a')
})

test('分支与待后继标记 + createdAt 升序排列', () => {
  const nodes = [
    node('p', 2000, 2100, { handoffUsed: true }),
    node('c1', 2500, 2600, { handoffUsed: true }),
    node('c2', 2600, 2700),
    node('early', 500, 500),
  ]
  const edges = [{ from: 'p', to: 'c1' }, { from: 'p', to: 'c2' }]
  const feed = buildChainFeed(nodes, edges, [], 'createdAt', false)

  assert.deepEqual(feed.items.map((g) => g.id), ['early', 'p'])
  const pChain = feed.chainById.get('p')
  assert.equal(pChain.branchCount, 1)
  assert.equal(pChain.awaitChild, true)
})

test('日热力聚合：按天分桶且强度归一化到 0..1', () => {
  const day1 = new Date(2026, 11, 1, 10, 0).getTime()
  const day1b = new Date(2026, 11, 1, 15, 0).getTime()
  const day2 = new Date(2026, 11, 2, 9, 0).getTime()
  const nodes = [
    node('n1', day1, day1, { bucket: 'b2' }),
    node('n2', day1b, day1b, { bucket: 'b1' }),
    node('n3', day2, day2, { bucket: 'b1' }),
  ]
  const feed = buildChainFeed(nodes, [{ from: 'n1', to: 'n2' }], [], 'lastAt', true)
  assert.equal(feed.heatmap.length, 2)
  assert.equal(feed.heatmap[0].dateKey, dayKeyOf(day1))
  assert.equal(feed.heatmap[0].count, 2)
  assert.equal(feed.heatmap[0].chainCount, 1)
  assert.equal(feed.heatmap[0].intensity, 1)
  assert.deepEqual(feed.heatmap[0].buckets, [{ bucket: 'b1', count: 1 }, { bucket: 'b2', count: 1 }])
  assert.equal(feed.heatmap[1].count, 1)
  assert.equal(feed.heatmap[1].intensity, 0.5)
  assert.deepEqual(feed.heatmap[1].buckets, [{ bucket: 'b1', count: 1 }])
})

test('规模性能基准：200 / 1000 / 5000 节点聚类耗时在预算内', () => {
  for (const size of [200, 1000, 5000]) {
    const nodes = []
    const edges = []
    for (let i = 0; i < size; i += 1) {
      nodes.push(node('s' + i, 1000000 + i * 1000, 1000000 + i * 1000))
      if (i % 4 !== 0 && i > 0) edges.push({ from: 's' + (i - 1), to: 's' + i })
    }
    const t0 = performance.now()
    const feed = buildChainFeed(nodes, edges, [], 'lastAt', true)
    const elapsed = performance.now() - t0
    assert.equal(feed.items.length, size / 4)
    assert.ok(elapsed < 100, `size=${size} took ${elapsed.toFixed(2)}ms`)
  }
})
