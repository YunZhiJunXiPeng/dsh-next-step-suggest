import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'

import { callCustomModel } from '../index.js'

const realFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = realFetch
})

function stubFetch(captured) {
  globalThis.fetch = async (url, init) => {
    captured.push({ url, body: JSON.parse(init.body), headers: init.headers })
    return new Response(JSON.stringify({
      choices: [{ message: { content: '已润色' } }],
    }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }
}

test('C-1 百炼 Qwen3 自定义模型请求显式关闭思考', async () => {
  const captured = []
  stubFetch(captured)
  const config = {
    mode: 'custom',
    baseURL: 'https://maas.qianwenaiapi.com/compatible-mode/v1',
    apiKey: 'test-key',
    model: 'qwen3.7-flash',
  }
  const text = await callCustomModel(config, 'ping', new AbortController().signal)
  assert.equal(text, '已润色')
  assert.equal(captured[0].url, 'https://maas.qianwenaiapi.com/compatible-mode/v1/chat/completions')
  assert.equal(captured[0].body.enable_thinking, false)
})

test('C-2 非百炼端点或非 Qwen3 模型不附加 enable_thinking', async () => {
  const captured = []
  stubFetch(captured)
  const signal = new AbortController().signal
  await callCustomModel({
    mode: 'custom',
    baseURL: 'https://api.deepseek.com/v1',
    apiKey: 'test-key',
    model: 'qwen3.7-flash',
  }, 'ping', signal)
  await callCustomModel({
    mode: 'custom',
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    apiKey: 'test-key',
    model: 'qwen-turbo',
  }, 'ping', signal)
  for (const call of captured) {
    assert.equal('enable_thinking' in call.body, false)
  }
})
