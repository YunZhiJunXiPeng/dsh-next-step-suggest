import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  PREFERENCES_STORAGE_KEY,
  clearSessionOverride,
  hasSessionOverride,
  loadPreferences,
  readPreferenceDoc,
  savePreferences,
} from '../src/core.mjs'

function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem(key) {
      return data.has(key) ? data.get(key) : null
    },
    setItem(key, value) {
      data.set(key, String(value))
    },
    removeItem(key) {
      data.delete(key)
    },
    dump() {
      return Object.fromEntries(data)
    },
  }
}

const base = {
  enabled: true,
  mode: 'auto',
  keywords: ['下一步'],
  maxLength: 1000,
  patterns: ['如果你想'],
  escDismiss: true,
  polish: false,
}

test('S-1 全局保存后所有会话一致', () => {
  const store = fakeStorage()
  savePreferences(store, { ...base, polish: true })
  assert.equal(loadPreferences(store, 'session-a').polish, true)
  assert.equal(loadPreferences(store, 'session-b').polish, true)
  assert.equal(loadPreferences(store).polish, true)
})

test('S-2 会话覆盖优先于全局', () => {
  const store = fakeStorage()
  savePreferences(store, { ...base, polish: false })
  savePreferences(store, { ...base, polish: true }, { scope: 'session', sessionId: 'session-a' })
  assert.equal(loadPreferences(store, 'session-a').polish, true)
  assert.equal(loadPreferences(store, 'session-b').polish, false)
})

test('S-3 全局修改不影响已覆盖会话', () => {
  const store = fakeStorage()
  savePreferences(store, { ...base, polish: true }, { scope: 'session', sessionId: 'session-a' })
  savePreferences(store, { ...base, polish: false })
  assert.equal(loadPreferences(store, 'session-a').polish, true)
  assert.equal(loadPreferences(store, 'session-b').polish, false)
})

test('S-4 清除覆盖后回到全局', () => {
  const store = fakeStorage()
  savePreferences(store, { ...base, polish: false })
  savePreferences(store, { ...base, polish: true }, { scope: 'session', sessionId: 'session-a' })
  assert.equal(hasSessionOverride(store, 'session-a'), true)
  assert.equal(clearSessionOverride(store, 'session-a'), true)
  assert.equal(hasSessionOverride(store, 'session-a'), false)
  assert.equal(loadPreferences(store, 'session-a').polish, false)
})

test('S-5 旧版扁平存储被识别为全局设置', () => {
  const store = fakeStorage({ [PREFERENCES_STORAGE_KEY]: JSON.stringify({ ...base, polish: true }) })
  const doc = readPreferenceDoc(store)
  assert.equal(doc.global.polish, true)
  assert.deepEqual(doc.sessions, {})
  assert.equal(loadPreferences(store, 'session-a').polish, true)
})

test('S-6 hasSessionOverride 无会话标识时为 false', () => {
  const store = fakeStorage()
  savePreferences(store, { ...base }, { scope: 'session', sessionId: 'session-a' })
  assert.equal(hasSessionOverride(store, undefined), false)
  assert.equal(hasSessionOverride(store, 'session-a'), true)
})

test('S-7 损坏存储回退默认且不抛错', () => {
  const store = fakeStorage({ [PREFERENCES_STORAGE_KEY]: '{{broken' })
  assert.equal(loadPreferences(store, 'session-a').enabled, true)
  assert.equal(hasSessionOverride(store, 'session-a'), false)
})

test('S-8 会话覆盖保存完整快照', () => {
  const store = fakeStorage()
  savePreferences(store, { ...base, polish: true, mode: 'hint-only' }, { scope: 'session', sessionId: 'session-a' })
  const loaded = loadPreferences(store, 'session-a')
  assert.equal(loaded.polish, true)
  assert.equal(loaded.mode, 'hint-only')
  assert.deepEqual(loaded.keywords, ['下一步'])
  assert.deepEqual(loaded.patterns, ['如果你想'])
})
