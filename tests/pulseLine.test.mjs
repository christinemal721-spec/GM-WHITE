import test from 'node:test'
import assert from 'node:assert/strict'
import { spectrum, cells, mixAt } from '../src/components/session/pulseLine.ts'

test('silence is flat and sustained sound does not retrigger on a timer', () => {
  const step = spectrum(24000, 2048)
  const bins = new Float32Array(1024).fill(-Infinity)
  assert.ok(step(bins, 40).every((x) => x === 0))
  bins[14] = -22
  const first = step(bins, 40).slice()
  const hot = first.indexOf(Math.max(...first))
  assert.ok(hot > 1 && hot < 10)
  for (let i = 0; i < 40; i++) step(bins, 40)
  const high = step(bins, 40)[hot]
  assert.ok(high > first[hot])
  assert.ok(step(null, 40)[hot] < high)
  for (let i = 0; i < 25; i++) step(null, 40)
  assert.ok(step(null, 40)[hot] < 0.01)
})
test('different voice bands peak separately, with a high centre and quiet edges', () => {
  const step = spectrum(24000, 2048)
  const bins = new Float32Array(1024).fill(-Infinity)
  bins[85] = -28
  const high = step(bins, 40).slice()
  assert.ok(high.indexOf(Math.max(...high)) > 15)
  bins.fill(-22)
  for (let i = 0; i < 12; i++) step(bins, 40)
  const bars = step(bins, 40)
  assert.ok(bars[0] > 12 && bars[30] < 1)
})
test('sparse decode fades and keeps the same cells', () => {
  assert.equal(cells.length, 61 * 29)
  const share = cells.filter((c) => c.decode).length / cells.length
  assert.ok(share > 0.2 && share < 0.29)
  assert.equal(mixAt(0.5, 0), 0)
  assert.equal(mixAt(0.5, 800), 1)
  assert.equal(mixAt(0.5, 2400), 0)
})
