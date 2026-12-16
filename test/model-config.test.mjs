import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  DEFAULT_POLISH_MODEL,
  POLISH_MODEL_EXAMPLES,
  buildOpenAIRequestBody,
  isAliyunEndpoint,
  isCustomModelReady,
  maskSecret,
  normalizeBaseURL,
  normalizeBaseURLInput,
  normalizePolishModel,
  shouldDisableThinking,
} from '../src/core.mjs'

test('M-1 默认配置跟随宿主模型', () => {
  assert.deepEqual(normalizePolishModel(undefined), { ...DEFAULT_POLISH_MODEL })
  assert.equal(normalizePolishModel(null).mode, 'host')
  assert.deepEqual(normalizePolishModel({}), { ...DEFAULT_POLISH_MODEL })
})

test('M-2 mode 非法值归一为 host', () => {
  assert.equal(normalizePolishModel({ mode: 'custom' }).mode, 'custom')
  assert.equal(normalizePolishModel({ mode: 'weird' }).mode, 'host')
  assert.equal(normalizePolishModel({ mode: 1 }).mode, 'host')
})

test('M-3 字段长度上限', () => {
  const longURL = 'https://a.com/' + 'x'.repeat(600)
  const longKey = 'k'.repeat(300)
  const longModel = 'm'.repeat(200)
  const config = normalizePolishModel({ mode: 'custom', baseURL: longURL, apiKey: longKey, model: longModel })
  assert.ok(config.baseURL.length <= 500)
  assert.ok(config.apiKey.length <= 200)
  assert.ok(config.model.length <= 100)
})

test('M-4 Base URL 规范化', () => {
  assert.equal(normalizeBaseURLInput('  https://api.deepseek.com/v1/  '), 'https://api.deepseek.com/v1')
  assert.equal(normalizeBaseURL('https://api.deepseek.com/v1'), 'https://api.deepseek.com/v1/chat/completions')
  assert.equal(normalizeBaseURL('https://api.deepseek.com/v1/'), 'https://api.deepseek.com/v1/chat/completions')
  assert.equal(normalizeBaseURL('https://api.deepseek.com'), 'https://api.deepseek.com/chat/completions')
  assert.equal(normalizeBaseURL('https://api.deepseek.com/v1/chat/completions'), 'https://api.deepseek.com/v1/chat/completions')
  assert.equal(normalizeBaseURL('ftp://x'), '')
  assert.equal(normalizeBaseURL(''), '')
})

test('M-5 掩码只暴露前后各 4 位', () => {
  assert.equal(maskSecret('sk-1234567890abcdef'), 'sk-1••••cdef')
  assert.equal(maskSecret('short'), 's••••')
  assert.equal(maskSecret(''), '')
  assert.equal(maskSecret(undefined), '')
})

test('M-6 自定义配置就绪判断', () => {
  assert.equal(isCustomModelReady({ mode: 'custom', baseURL: 'https://a.com/v1', apiKey: 'k', model: 'm' }), true)
  assert.equal(isCustomModelReady({ mode: 'custom', baseURL: '', apiKey: 'k', model: 'm' }), false)
  assert.equal(isCustomModelReady({ mode: 'custom', baseURL: 'https://a.com', apiKey: '', model: 'm' }), false)
  assert.equal(isCustomModelReady({ mode: 'host', baseURL: 'https://a.com', apiKey: 'k', model: 'm' }), false)
  assert.equal(isCustomModelReady(undefined), false)
})

test('M-7 请求体包含模型、系统与用户消息', () => {
  const body = buildOpenAIRequestBody('deepseek-chat', '你是润色器', '如果你想继续')
  assert.equal(body.model, 'deepseek-chat')
  assert.equal(body.temperature, 0.2)
  assert.equal(body.max_tokens, 256)
  assert.equal(body.messages[0].role, 'system')
  assert.equal(body.messages[0].content, '你是润色器')
  assert.equal(body.messages[1].role, 'user')
  assert.match(body.messages[1].content, /如果你想继续/u)
})

test('M-8 提供经济型模型示例', () => {
  assert.ok(POLISH_MODEL_EXAMPLES.length >= 3)
  assert.ok(POLISH_MODEL_EXAMPLES.includes('deepseek-chat'))
})

test('M-9 百炼 Qwen3 模型自动关闭思考', () => {
  assert.equal(isAliyunEndpoint('https://dashscope.aliyuncs.com/compatible-mode/v1'), true)
  assert.equal(isAliyunEndpoint('https://maas.qianwenaiapi.com/compatible-mode/v1'), true)
  assert.equal(isAliyunEndpoint('https://api.deepseek.com/v1'), false)
  assert.equal(isAliyunEndpoint(''), false)
  assert.equal(isAliyunEndpoint('not a url'), false)
  assert.equal(shouldDisableThinking('https://maas.qianwenaiapi.com/compatible-mode/v1', 'qwen3.7-flash'), true)
  assert.equal(shouldDisableThinking('https://dashscope.aliyuncs.com/compatible-mode/v1', 'qwen3.8-max'), true)
  assert.equal(shouldDisableThinking('https://dashscope.aliyuncs.com/compatible-mode/v1', 'qwen3'), true)
  assert.equal(shouldDisableThinking('https://dashscope.aliyuncs.com/compatible-mode/v1', 'qwen-turbo'), false)
  assert.equal(shouldDisableThinking('https://api.deepseek.com/v1', 'qwen3.7-flash'), false)
  assert.equal(shouldDisableThinking('not a url', 'qwen3.7-flash'), false)
})
