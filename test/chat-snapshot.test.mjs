import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  assistantText,
  findLastAssistant,
  normalizeAssistantNode,
  visibleChatNodes,
} from '../src/core.mjs'

function assistantStep(key, seq, turn, blocks, options = {}) {
  return {
    key,
    kind: 'assistant-step',
    anchorSeq: seq,
    data: {
      status: options.status || 'settled',
      turn,
      step: options.step || 1,
      blocks,
      ...(options.finalNode === false ? {} : {
        finalNode: {
          kind: 'assistant',
          seq,
          turn,
          blocks,
          ...(options.interrupted === true ? { interrupted: true } : {}),
        },
      }),
    },
  }
}

function chatOf(entries, order = entries.map(([key]) => key)) {
  const nodes = new Map(entries)
  return {
    order,
    nodes: { get: (key) => nodes.get(key) },
    timeline: { turns: new Map() },
  }
}

test('V-1 按 order 读取新版 nodes.get，不依赖 legacy', () => {
  const first = { key: 'first', kind: 'user' }
  const second = { key: 'second', kind: 'assistant-step', data: {} }
  const chat = chatOf([['first', first], ['second', second]], ['second', 'missing', 'first'])
  assert.equal('legacy' in chat, false)
  assert.deepEqual(visibleChatNodes(chat), [second, first])
  assert.deepEqual(visibleChatNodes(null), [])
  assert.deepEqual(visibleChatNodes({ order: [], nodes: {} }), [])
})

test('V-2 新版 assistant-step 只取 settled，跳过 running 和 interrupted', () => {
  const settled = assistantStep('a1', 11, 1, [{ kind: 'text', text: '已完成的回答' }])
  const running = assistantStep('a2', 12, 2, [{ kind: 'text', text: '还在输出' }], {
    status: 'running',
    finalNode: false,
  })
  const interrupted = assistantStep('a3', 13, 3, [{ kind: 'text', text: '被中断的回答' }], {
    status: 'interrupted',
    interrupted: true,
  })
  const chat = chatOf([
    ['u1', { key: 'u1', kind: 'user' }],
    ['a1', settled],
    ['a2', running],
    ['a3', interrupted],
    ['tool', { key: 'tool', kind: 'tool-call', data: {} }],
  ])
  const result = findLastAssistant(visibleChatNodes(chat))
  assert.ok(result)
  assert.equal(result.seq, 11)
  assert.equal(result.turn, 1)
  assert.equal(assistantText(result), '已完成的回答')
})

test('V-3 新版助手节点文本只拼接 text 块', () => {
  const node = assistantStep('a1', 21, 4, [
    { kind: 'reasoning', text: '思考' },
    { kind: 'text', text: '第一段' },
    { kind: 'tool-call', name: 'bash' },
    { kind: 'text', text: '第二段' },
  ])
  const result = findLastAssistant([node])
  assert.ok(result)
  assert.equal(result.seq, 21)
  assert.equal(result.turn, 4)
  assert.equal(assistantText(result), '第一段\n第二段')
})

test('V-4 没有 finalNode 时用 anchorSeq，结构不完整则忽略', () => {
  const node = assistantStep('a1', 31.5, 5, [{ kind: 'text', text: '回答' }], { finalNode: false })
  assert.equal(normalizeAssistantNode(node).seq, 31.5)
  assert.equal(normalizeAssistantNode({ kind: 'assistant-step', data: { status: 'settled', turn: 1, blocks: [] } }), null)
  assert.equal(normalizeAssistantNode({ kind: 'assistant-step', data: { status: 'settled', turn: 1 } }), null)
  assert.equal(normalizeAssistantNode({ kind: 'assistant-step', data: { status: 'settled', blocks: [] } }), null)
  assert.equal(normalizeAssistantNode(null), null)
})

test('V-5 保留旧 assistant 节点的兼容读取', () => {
  const result = findLastAssistant([
    { kind: 'assistant', seq: 7, turn: 1, blocks: [{ kind: 'text', text: '旧回答' }] },
    { kind: 'assistant', seq: 8, turn: 2, interrupted: true },
  ])
  assert.equal(result.seq, 7)
  assert.equal(assistantText(result), '旧回答')
})
