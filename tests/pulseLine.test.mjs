import test from 'node:test'
import assert from 'node:assert/strict'
import { pulseLine, beatDetector } from '../src/components/session/pulseLine.ts'
test('speech beats peak centrally and settle into silence', () => {
  const line = new Float32Array(761)
  const detect = beatDetector()
  assert.equal(detect(5, 0.01, false), undefined)
  const beat = detect(100, 0.92, false)
  assert.ok(beat)
  assert.equal(detect(158, 0.93, false), undefined)
  pulseLine(line, [beat], 246)
  const peak = (a, b) => Math.max(...line.slice(a, b).map(Math.abs))
  assert.ok(peak(240, 520) > 0.45)
  assert.ok(peak(0, 150) < 0.08 && peak(610, 760) < 0.08)
  pulseLine(line, [beat], 1000)
  assert.equal(peak(0, 761), 0)
})
test('AI audio has a gentler cadence and silence produces no beats', () => {
  for (const ai of [true, false]) {
    const detect = beatDetector()
    assert.ok(detect(0, 0.8, ai))
    assert.equal(!!detect(200, 0.85, ai), !ai)
    assert.equal(detect(800, 0, ai), undefined)
  }
})
