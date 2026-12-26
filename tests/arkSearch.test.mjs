import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { registerHooks, stripTypeScriptTypes } from 'node:module'
import { arkSearchFields, canArkSearch, collectArkCitations } from '../src/services/api/arkSearch.ts'

const models = ['deepseek-v4-1-flash-261214', 'doubao-seed-2-2-turbo-261215', 'glm-5-4-261123', 'kimi-k3-1-pro-261024']

test('Ark search supports documented models and explicit opaque endpoints only', () => {
  for (const model of [...models, 'ep-example']) {
    assert.equal(canArkSearch(model), true)
    assert.deepEqual(arkSearchFields(model, false), {})
    assert.deepEqual(arkSearchFields(model, true).web_search_options, {})
  }
  for (const model of ['', 'doubao-image', 'deepseek-v4-pro', 'unlisted-model']) {
    assert.equal(canArkSearch(model), false)
    assert.deepEqual(arkSearchFields(model, true), {})
  }
  assert.deepEqual(arkSearchFields(models[0], true), { web_search_options: {} })
  assert.deepEqual(arkSearchFields(models[2], true), {
    web_search_options: {}, stream_options: { include_usage: true },
  })
})

test('citations only include genuine de-duplicated http(s) URLs and do not invent positions', () => {
  const map = new Map()
  const source = { type: 'url_citation', url_citation: { url: 'https://example.com/a', title: 'Source A' } }
  collectArkCitations([source, source, { type: 'url_citation', url_citation: { url: 'javascript:alert(1)' } }, {}], map)
  assert.deepEqual([...map.values()], [{ type: 'web_search_result_location', url: 'https://example.com/a', title: 'Source A', cited_text: '', encrypted_index: '' }])
})

// Exercise the real streamMessage adapter with mocked API transport and the actual SSE parser.
// The browser-only DB/image modules are not involved in the text requests.
const settings = { apiSource: 'ark', model: models[0] }
globalThis.arkSearchMocks = {
  settings,
  useSettings: { getState: () => settings },
  resolveApiProtocol: () => settings.apiSource === 'deepseek' ? 'deepseek' : 'openai',
  resolveApiBase: () => settings.apiSource === 'ark' ? 'https://ark.cn-beijing.volces.com/api/v3' : 'https://example.com',
  translate: (value) => value,
  loadFile: () => { throw new Error('not needed') },
  toSupportedImage: () => { throw new Error('not needed') },
}
const hooks = registerHooks({
  load(url, ctx, next) {
    if (url.endsWith('/api/client.ts')) {
      return { format: 'module', source: stripTypeScriptTypes(readFileSync(new URL(url),'utf8'), {mode:'transform'}), shortCircuit: true }
    }
    return next(url, ctx)
  },
  resolve(spec, ctx, next) {
    if (ctx.parentURL?.endsWith('/api/client.ts') && /i18n\/index|chat\/db|imageFormat|settings/.test(spec)) {
      return { url: 'data:text/javascript,' + encodeURIComponent('export const {useSettings,resolveApiProtocol,resolveApiBase,translate,loadFile,toSupportedImage}=globalThis.arkSearchMocks'), shortCircuit:true }
    }
    if (ctx.parentURL?.endsWith('/chat/view.ts') && /i18n\/index/.test(spec)) {
      return { url: 'data:text/javascript,' + encodeURIComponent('export const {translate}=globalThis.arkSearchMocks'), shortCircuit:true }
    }
    if (spec.startsWith('.') && spec.endsWith('.js')) return next(spec.replace(/\.js$/, '.ts'), ctx)
    return next(spec, ctx)
  },
})
const { streamMessage } = await import('../src/services/api/client.ts')
const { applyEvent } = await import('../src/services/chat/reply.ts')
const { buildReplyView } = await import('../src/services/chat/view.ts')
hooks.deregister()

test('actual text request adapter: opt-in Ark payload, real usage count and rendered citations', async (t) => {
  const original = globalThis.fetch
  t.after(()=>{ globalThis.fetch=original; settings.apiSource='ark' })
  let captured=[]
  const annotation = { type:'url_citation', url_citation:{ url:'https://example.com/actual', title:'Actual source' } }
  const chunks = [
    {id:'r',model:models[0],choices:[{delta:{reasoning_content:'查证'}}]},
    {id:'r',choices:[{delta:{content:'有结果。',annotations:[annotation]}}]},
    {id:'r',choices:[{delta:{annotations:[annotation]},finish_reason:'stop'}],usage:{prompt_tokens:20,completion_tokens:5,tool_usage:{web_search:2}}},
    {choices:[],usage:{prompt_tokens:20,completion_tokens:5}},
  ]
  globalThis.fetch = async (url, init) => {
    captured.push({url,body:JSON.parse(init.body)})
    const data = chunks.map(chunk=>'data: '+JSON.stringify(chunk)+'\n\n').join('')+'data: [DONE]\n\n'
    return new Response(data,{headers:{'Content-Type':'text/event-stream'}})
  }
  const base = {model:models[0],system:'unchanged',messages:[{role:'user',content:'新闻'}],thinking:{type:'disabled'},tools:[]}
  const run = async (body, voice=false) => {
    let reply = {id:'demo',role:'assistant',status:'pending',blocks:[],prefix:true}
    const indexes = new Map()
    for await (const event of streamMessage('mock',body,new AbortController().signal,voice)) {
      reply = applyEvent(reply,event,Date.now(),indexes)
    }
    return reply
  }
  const enabled = await run({...base,arkWebSearch:true})
  assert.equal(captured[0].url,'https://ark.cn-beijing.volces.com/api/v3/chat/completions')
  assert.deepEqual(captured[0].body.web_search_options,{})
  assert.equal(captured[0].body.tools,undefined)
  assert.equal(captured[0].body.arkWebSearch,undefined)
  assert.equal(captured[0].body.messages[0].content,'unchanged')
  assert.equal(enabled.usage.server_tool_use.web_search_requests,2)
  assert.equal(enabled.usage.output_tokens,5)
  const view = buildReplyView(enabled,false)
  assert.equal(view.answer.markdown,'有结果。[citation:1]')
  assert.equal(view.sources[0].url,'https://example.com/actual')
  assert.equal(view.sources.length,1)
  // Off, voice and unrelated OpenAI-compatible sources must not use Ark search.
  for (const [provider,body,voice] of [
    ['ark',base,false], ['ark',{...base,arkWebSearch:true},true],
    ['ark',{...base,model:'unsupported',arkWebSearch:true},false],
    ['siliconflow',{...base,arkWebSearch:true},false],
    ['openrouter',{...base,arkWebSearch:true},false],
    ['custom',{...base,arkWebSearch:true},false],
  ]) {
    settings.apiSource=provider
    const reply=await run(body,voice)
    assert.equal('web_search_options' in captured.at(-1).body,false)
    assert.equal(reply.usage?.server_tool_use,undefined)
    assert.equal(buildReplyView(reply,false).sources.length,0)
  }
})

test('settings are isolated and composer/store use explicit Ark opt-in', () => {
  const read = path => readFileSync(new URL('../src/'+path,import.meta.url),'utf8')
  assert.match(read('services/settings.ts'),/arkSearch: read\(KEYS\.arkSearch\) === 'true'/)
  const ui=read('components/chatInput/ChatInput.tsx')
  assert.match(ui,/const showSearch = !openAi \|\| arkSearch/)
  assert.match(ui,/arkSearch \? setArkSearch\(!search\) : setSearch\(!search\)/)
  assert.match(read('services/chat/store.ts'),/settings\.apiSource === 'ark' && !request\.voice && initial\.search && settings\.arkSearch && canArkSearch\(requestModel\)/)
})
