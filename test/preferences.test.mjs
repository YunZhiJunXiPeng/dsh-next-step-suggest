import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  DEFAULT_KEYWORDS,
  DEFAULT_MAX_LENGTH,
  PREFERENCES_STORAGE_KEY,
  loadPreferences,
  mergePreferences,
  normalizeKeywords,
  normalizeMaxLength,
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

test('P-1 无存储时返回默认偏好', () => {
  const preferences = loadPreferences(fakeStorage())
  assert.equal(preferences.enabled, true)
  assert.equal(preferences.mode, 'auto')
  assert.deepEqual(preferences.keywords, [...DEFAULT_KEYWORDS])
  assert.equal(preferences.maxLength, DEFAULT_MAX_LENGTH)
  assert.equal(preferences.escDismiss, true)
  assert.equal(preferences.polish, false)
})

test('P-2 存储损坏时回退默认并保留可用字段', () => {
  const store = fakeStorage({ [PREFERENCES_STORAGE_KEY]: '{broken json' })
  const preferences = loadPreferences(store)
  assert.equal(preferences.enabled, true)
  assert.equal(preferences.mode, 'auto')
})

test('P-3 部分字段合并', () => {
  const store = fakeStorage({ [PREFERENCES_STORAGE_KEY]: JSON.stringify({ enabled: false, mode: 'hint-only' }) })
  const preferences = loadPreferences(store)
  assert.equal(preferences.enabled, false)
  assert.equal(preferences.mode, 'hint-only')
  assert.deepEqual(preferences.keywords, [...DEFAULT_KEYWORDS])
  assert.equal(preferences.maxLength, DEFAULT_MAX_LENGTH)
  assert.equal(preferences.escDismiss, true)
  assert.equal(preferences.polish, false)
})

test('P-4 关键词空数组视为使用默认', () => {
  assert.deepEqual(normalizeKeywords([]), [...DEFAULT_KEYWORDS])
  assert.deepEqual(normalizeKeywords(['', '  ']), [...DEFAULT_KEYWORDS])
  assert.deepEqual(normalizeKeywords(['建议']), ['建议'])
})

test('P-5 长度上限非法值回退', () => {
  assert.equal(normalizeMaxLength(0), DEFAULT_MAX_LENGTH)
  assert.equal(normalizeMaxLength(-5), DEFAULT_MAX_LENGTH)
  assert.equal(normalizeMaxLength(5000), DEFAULT_MAX_LENGTH)
  assert.equal(normalizeMaxLength('abc'), DEFAULT_MAX_LENGTH)
  assert.equal(normalizeMaxLength(800), 800)
})

test('P-6 非法 mode 归一为 auto', () => {
  assert.equal(mergePreferences({ mode: 'weird' }).mode, 'auto')
  assert.equal(mergePreferences({ mode: 'hint-only' }).mode, 'hint-only')
})

test('P-7 保存后可读回', () => {
  const store = fakeStorage()
  const preferences = {
    enabled: false,
    mode: 'hint-only',
    keywords: ['建议'],
    maxLength: 500,
    patterns: ['要不你'],
    escDismiss: false,
    polish: true,
    judge: true,
    llmExtract: true,
    model: { mode: 'host', baseURL: '', apiKey: '', model: '' },
  }
  assert.equal(savePreferences(store, preferences), true)
  const stored = JSON.parse(store.dump()[PREFERENCES_STORAGE_KEY])
  assert.equal(stored.global.enabled, false)
  assert.deepEqual(stored.global.keywords, ['建议'])
  assert.equal(stored.global.maxLength, 500)
  assert.deepEqual(stored.global.patterns, ['要不你'])
  assert.equal(stored.global.escDismiss, false)
  assert.equal(stored.global.polish, true)
  assert.deepEqual(stored.sessions, {})
  assert.deepEqual(loadPreferences(store), preferences)
})

test('P-9 escDismiss 关闭后保持关闭', () => {
  const store = fakeStorage({ [PREFERENCES_STORAGE_KEY]: JSON.stringify({ escDismiss: false }) })
  assert.equal(loadPreferences(store).escDismiss, false)
  assert.equal(mergePreferences({ escDismiss: undefined }).escDismiss, true)
})

test('P-10 polish 只有显式 true 才开启', () => {
  assert.equal(mergePreferences({}).polish, false)
  assert.equal(mergePreferences({ polish: true }).polish, true)
  assert.equal(mergePreferences({ polish: 'yes' }).polish, false)
  assert.equal(mergePreferences({ polish: false }).polish, false)
})

test('P-8 无存储时保存返回 false 且不抛错', () => {
  assert.equal(savePreferences(undefined, { enabled: true }), false)
})
