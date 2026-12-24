import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeMarkdown } from '../src/services/markdown/normalize.ts'
import { toMdAst } from '../src/services/markdown/parse.ts'

function parse(input) {
  const ast = toMdAst(normalizeMarkdown(input), { sources: undefined, disableLink: false })
  const bold = []
  const read = (node) => {
    const value = node.children?.map(read).join('') ?? node.value ?? ''
    if (node.type === 'strong') bold.push(value)
    return value
  }
  return { plain: read(ast), bold }
}

test('quoted Chinese reply with missing closing stars and reversed quote', () => {
  const line = '“不过……如果你非要问我‘想’吃什么，我倒是真有个想尝一口的东西。“'
  assert.deepEqual(parse('**' + line), { plain: line, bold: [line] })
})
test('punctuation and emoji outside emphasis stay outside', () => {
  for (const suffix of ['A', '1017', '🌹', '（笑）', '—然后', '，', '✨️', '...']) {
    assert.deepEqual(parse('**“你好！”**' + suffix), {
      plain: '“你好！”' + suffix,
      bold: ['“你好！”'],
    })
  }
  assert.deepEqual(parse('**「你好」🌹'), { plain: '「你好」🌹', bold: ['「你好」'] })
  assert.deepEqual(parse('**“你好。” **'), { plain: '“你好。”', bold: ['“你好。”'] })
})
test('unfinished text, escapes and code do not become bold', () => {
  for (const value of [
    '**“还没说完',
    '2**10',
    '`**“你好”`',
    '```\n**“你好”\n```',
    String.raw`\*\*你好\*\*`,
  ]) {
    assert.deepEqual(parse(value).bold, [])
  }
  assert.deepEqual(parse('**甲**和**乙**').bold, ['甲', '乙'])
})
