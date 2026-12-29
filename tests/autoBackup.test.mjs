import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// Exercise the real save flow without reading any chat history or using the OS share sheet.
const stubs = {
  './chat/backup.js': 'export const exportHistory = async () => ({blob: new Blob(["zip"])})',
  './chat/db.js': 'export const saveBackup = async () => {}; export const loadBackup = async () => null',
  './chat/store.js': 'export const onReplyDone = () => {}',
  './storageHealth.js': 'export const backupsPaused = () => false',
  './settings.js': 'export const useSettings = {}',
}
const storage = new Map()
Object.defineProperty(globalThis, 'localStorage', {value: {
  getItem: k => storage.get(k) ?? null, setItem: (k,v) => storage.set(k,v),
}})
const hook = registerHooks({
  resolve(key, ctx, next) {
    if (ctx.parentURL?.endsWith('/autoBackup.ts')) {
      if (key in stubs) return {url:'data:text/javascript,'+encodeURIComponent(stubs[key]), shortCircuit:true}
      if (key === './backupReminder.js') return next('./backupReminder.ts',ctx)
    }
    return next(key,ctx)
  }
})
const { runAutoBackup, saveLatestBackup, useAutoBackup, confirmBackupDownload, dismissBackupPrompt } =
  await import('../src/services/autoBackup.ts')
hook.deregister()
const state = useAutoBackup.getState
const savedKey = 'gmwhite:auto-backup-saved'
const noSave = () => {
  assert.equal(state().savedAt, null)
  assert.equal(storage.has(savedKey),false)
  assert.equal(storage.has('gmwhite:last-export'),false)
}
test.beforeEach(async t => {
  storage.clear()
  useAutoBackup.setState({savedAt:null})
  delete navigator.share
  delete navigator.canShare
  t.mock.timers.enable({apis:['setTimeout']})
  await runAutoBackup()
})

test('share starts synchronously and a second tap cannot open a second sheet', async () => {
  let calls=0
  navigator.share = async ({files}) => { calls++; assert.equal(files[0].type,'application/zip') }
  const first = saveLatestBackup()
  assert.equal(calls,1)
  await Promise.all([first,saveLatestBackup()])
  assert.equal(calls,1)
  assert.equal(state().prompt,null)
  assert.equal(storage.get(savedKey),String(state().latestAt))
})

test('cancel and rejection leave reminder actionable, retry succeeds', async () => {
  for (const [name,prompt] of [['AbortError','cancelled'],['NotAllowedError','failed']]) {
    navigator.share = async () => {throw new DOMException('',name)}
    await saveLatestBackup()
    assert.equal(state().prompt,prompt)
    noSave()
  }
  navigator.share = async () => {}
  await saveLatestBackup()
  assert.equal(state().savedAt,state().latestAt)
})

test('blocked download or dismissal does not count as a saved file', async t => {
  const link = {click(){},remove(){}}
  globalThis.document = {body:{appendChild(){}},createElement:()=>link}
  t.mock.method(URL,'createObjectURL',()=> 'blob:mock')
  navigator.canShare = () => false
  navigator.share = async () => assert.fail('unexpected share')
  await saveLatestBackup()
  assert.equal(state().prompt,'download')
  noSave()
  dismissBackupPrompt()
  confirmBackupDownload()
  noSave()
  link.click = () => {throw new Error('blocked')}
  await saveLatestBackup(true)
  assert.equal(state().prompt,'downloadFailed')
  noSave()
  link.click = () => {}
  await saveLatestBackup(true)
  confirmBackupDownload()
  assert.equal(state().savedAt,state().latestAt)
  assert.equal(state().prompt,null)
})

test('stalled share allows manual download and late completion cannot confirm it', async t => {
  globalThis.document = {body:{appendChild(){}},createElement:()=>({click(){},remove(){}})}
  t.mock.method(URL,'createObjectURL',()=> 'blob:mock')
  const deferred = Promise.withResolvers()
  navigator.share = () => deferred.promise
  const first = saveLatestBackup()
  t.mock.timers.tick(8000)
  assert.equal(state().prompt,'waiting')
  await saveLatestBackup(true)
  deferred.resolve()
  await first
  assert.equal(state().prompt,'download')
  noSave()
})

test('old share cannot clear newer backup', async () => {
  const deferred = Promise.withResolvers()
  navigator.share = () => deferred.promise
  const pending = saveLatestBackup()
  await runAutoBackup()
  deferred.resolve()
  await pending
  assert.equal(state().prompt,'save')
  noSave()
})
