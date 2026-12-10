import test from 'node:test'
import assert from 'node:assert/strict'
import { bucketAccent, buildBucketColorMap, computeVirtualSlice, offsetOfIndex } from '../lib/geometry/virtual.js'

test('computeVirtualSlice：空列表返回零切片', () => {
  assert.deepStrictEqual(computeVirtualSlice([], 0, 400), {
    start: 0, end: 0, topPad: 0, bottomPad: 0, totalH: 0,
  })
})

test('computeVirtualSlice：顶部/中部/底部滚动窗口与 spacer 求和等于总高', () => {
  const heights = [76, 36, 36, 76, 36, 76, 36, 36, 36, 76]
  const total = heights.reduce((a, b) => a + b, 0)

  const top = computeVirtualSlice(heights, 0, 120, 40)
  assert.equal(top.start, 0)
  assert.equal(top.topPad, 0)
  assert.equal(top.totalH, total)
  assert.ok(top.end >= 2 && top.end < heights.length)

  const mid = computeVirtualSlice(heights, 180, 120, 20)
  assert.ok(mid.start > 0)
  assert.ok(mid.end <= heights.length)
  const visibleSum = heights.slice(mid.start, mid.end).reduce((a, b) => a + b, 0)
  assert.equal(mid.topPad + visibleSum + mid.bottomPad, total)

  const pastEnd = computeVirtualSlice(heights, 9999, 120, 0)
  assert.deepStrictEqual(pastEnd, {
    start: heights.length, end: heights.length, topPad: total, bottomPad: 0, totalH: total,
  })

  // 恰好落在边界处触发 end 前进
  const exactBoundary = computeVirtualSlice([50, 50, 50], 0, 75, 0)
  assert.equal(exactBoundary.start, 0)
  assert.equal(exactBoundary.end, 2)
  assert.equal(exactBoundary.bottomPad, 50)
})

test('computeVirtualSlice：负数高度与负数视口安全夹紧', () => {
  const s = computeVirtualSlice([-10, 40, 40], -50, -20, -5)
  assert.equal(s.totalH, 80)
  assert.equal(s.start, 1)
  assert.equal(s.end, 2)
})

test('bucketAccent：确定性映射且覆盖全部颜色', () => {
  const seen = new Set()
  for (let i = 0; i < 40; i += 1) {
    const c1 = bucketAccent('ws-' + String(i))
    const c2 = bucketAccent('ws-' + String(i))
    assert.equal(c1, c2)
    assert.match(c1, /^#[0-9a-f]{6}$/)
    seen.add(c1)
  }
  assert.equal(seen.size, 6)
})

test('buildBucketColorMap：为每个工作区分配互不冲突的唯一颜色（含超出基础色板）', () => {
  const names = Array.from({ length: 18 }, (_, i) => 'ws-' + String(i).padStart(2, '0'))
  const map1 = buildBucketColorMap([...names, 'ws-00'])
  const map2 = buildBucketColorMap([...names].reverse())
  assert.equal(map1.size, 18)
  const colors = new Set(map1.values())
  assert.equal(colors.size, 18)
  for (const name of names) assert.equal(map1.get(name), map2.get(name))
})

test('offsetOfIndex：计算指定下标前的累计高度并夹紧边界', () => {
  const heights = [82, -5, 44, 44]
  assert.equal(offsetOfIndex(heights, -1), 0)
  assert.equal(offsetOfIndex(heights, 0), 0)
  assert.equal(offsetOfIndex(heights, 2), 82)
  assert.equal(offsetOfIndex(heights, 99), 170)
})
