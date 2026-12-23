import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = file => readFileSync(new URL('../src/services/' + file, import.meta.url), 'utf8')

test('GM uses the neutral DS identity and opt-in anchors only', () => {
  const store = source('chat/store.ts')
  assert.equal(store.match(/^const SYSTEM_PROMPT = (.*)$/m)?.[1], "'该助手为DeepSeek，由深度求索公司创造。'")
  const memory = source('memory.ts')
  assert.doesNotMatch(memory + store, /DEFAULT_PERSONA|personaEnabled|gmwhite:memory/)
  assert.match(memory, /gmwhite:core-anchors:v2/)
  const recall = source('chat/recall.ts')
  assert.match(recall, /User: \$\{user\.content/)
  assert.match(recall, /Assistant: \$\{getReplyText/)
})
