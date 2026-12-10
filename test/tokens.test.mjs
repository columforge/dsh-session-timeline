import test from 'node:test'
import assert from 'node:assert/strict'

import {
  DARK_PALETTE,
  LIGHT_PALETTE,
  contrastRatio,
  meetsContrast,
  relativeLuminance,
} from '../lib/geometry/tokens.js'

test('relativeLuminance 与 contrastRatio 基本边界', () => {
  assert.equal(relativeLuminance('#000000'), 0)
  assert.equal(relativeLuminance('#ffffff'), 1)
  assert.equal(relativeLuminance('invalid'), 0)
  assert.equal(relativeLuminance('#zzzzzz'), 0)
  assert.ok(relativeLuminance('808080') > 0.2)
  assert.ok(Math.abs(contrastRatio('#000000', '#ffffff') - 21) < 0.01)
  assert.equal(contrastRatio('#ffffff', '#ffffff'), 1)
})

test('亮色主题语义色满足 WCAG 非文本 >= 3.0 与文本 >= 4.5 对比度', () => {
  const bg = LIGHT_PALETTE.surface
  for (const [name, color] of [
    ['branch', LIGHT_PALETTE.branch],
    ['manual', LIGHT_PALETTE.manual],
    ['awaitParent', LIGHT_PALETTE.awaitParent],
    ['awaitChild', LIGHT_PALETTE.awaitChild],
  ]) {
    assert.ok(meetsContrast(color, bg, 3.0), `light ${name} (${color}) < 3:1`)
    assert.ok(meetsContrast(color, bg, 4.5), `light ${name} (${color}) < 4.5:1`)
  }
})

test('暗色主题语义色满足 WCAG 非文本 >= 3.0 与文本 >= 4.5 对比度', () => {
  const bg = DARK_PALETTE.surface
  for (const [name, color] of [
    ['branch', DARK_PALETTE.branch],
    ['manual', DARK_PALETTE.manual],
    ['awaitParent', DARK_PALETTE.awaitParent],
    ['awaitChild', DARK_PALETTE.awaitChild],
  ]) {
    assert.ok(meetsContrast(color, bg, 3.0), `dark ${name} (${color}) < 3:1`)
    assert.ok(meetsContrast(color, bg, 4.5), `dark ${name} (${color}) < 4.5:1`)
  }
})
