import assert from 'node:assert/strict'
import { test } from 'node:test'

import { assistantText, extractSuggestion, findLastAssistant, suggestionSummary } from '../src/core.mjs'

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
  }
}

test('T-1 识别中文标题并给出去标题文本', () => {
  const result = extractSuggestion('## 下一步\n运行 /speckit-implement 开始实现')
  assert.ok(result)
  assert.equal(result.text, '运行 /speckit-implement 开始实现')
  assert.equal(result.truncated, false)
})

test('T-2 无建议标题返回 null', () => {
  assert.equal(extractSuggestion('这是一段普通回答，没有任何建议标题。'), null)
})

test('T-3 多处标题取最后一处', () => {
  const markdown = '## 下一步\n先做 A\n\n## 下一步\n再做 B'
  const result = extractSuggestion(markdown)
  assert.ok(result)
  assert.equal(result.text, '再做 B')
})

test('T-4 标题下无内容返回 null', () => {
  assert.equal(extractSuggestion('## 下一步\n'), null)
  assert.equal(extractSuggestion('## 下一步\n\n'), null)
})

test('T-5 列表内容保留列表结构', () => {
  const result = extractSuggestion('## 下一步\n1. 审查 spec\n2. 运行实现')
  assert.ok(result)
  assert.equal(result.text, '1. 审查 spec\n2. 运行实现')
})

test('T-6 加粗标题行命中', () => {
  const result = extractSuggestion('**接下来**：提交代码并推送')
  assert.ok(result)
  assert.equal(result.text, '提交代码并推送')
})

test('T-7 代码块内的标题不识别', () => {
  const markdown = '```js\n## 下一步\nrun()\n```'
  assert.equal(extractSuggestion(markdown), null)
})

test('T-8 超长文本截断并标注', () => {
  const long = '甲'.repeat(1500)
  const result = extractSuggestion(`## 下一步\n${long}`)
  assert.ok(result)
  assert.equal(result.truncated, true)
  assert.ok(result.text.endsWith('（已截断）'))
  assert.ok(result.text.length <= 1010)
})

test('T-9 英文标题命中', () => {
  const result = extractSuggestion('### Next steps\nRun the tests')
  assert.ok(result)
  assert.equal(result.text, 'Run the tests')
})

test('T-10 自定义关键词生效', () => {
  const result = extractSuggestion('## 建议\n先备份', { keywords: ['建议'] })
  assert.ok(result)
  assert.equal(result.text, '先备份')
  assert.equal(extractSuggestion('## 下一步\n做事情', { keywords: ['建议'] }), null)
})

test('T-11 行首 emoji 装饰被忽略', () => {
  const result = extractSuggestion('👉 ## 下一步\n继续推进')
  assert.ok(result)
  assert.equal(result.text, '继续推进')
})

test('T-12 标题后紧跟更高级标题视为空段落', () => {
  assert.equal(extractSuggestion('## 下一步\n# 总结\n内容'), null)
})

test('T-13 强调符号与反引号被清理', () => {
  const result = extractSuggestion('## 下一步\n运行 **npm test** 和 `node build.mjs`')
  assert.ok(result)
  assert.equal(result.text, '运行 npm test 和 node build.mjs')
})

test('T-14 assistantText 只拼接文本块', () => {
  const node = {
    blocks: [
      { kind: 'reasoning', text: '思考' },
      { kind: 'text', text: '第一段' },
      { kind: 'tool-call', name: 'bash' },
      { kind: 'text', text: '第二段' },
    ],
  }
  assert.equal(assistantText(node), '第一段\n第二段')
  assert.equal(assistantText(null), '')
})

test('T-15 findLastAssistant 跳过中断节点', () => {
  const nodes = [
    { kind: 'assistant', seq: 1 },
    { kind: 'assistant', seq: 2, interrupted: true },
    { kind: 'user', seq: 3 },
  ]
  assert.equal(findLastAssistant(nodes).seq, 1)
  assert.equal(findLastAssistant([{ kind: 'user' }]), null)
})

test('T-16 suggestionSummary 取首行并截断', () => {
  assert.equal(suggestionSummary('第一行\n第二行'), '第一行')
  assert.equal(suggestionSummary('a'.repeat(80)).length, 61)
})

test('T-17 非字符串输入不抛错', () => {
  assert.equal(extractSuggestion(undefined), null)
  assert.equal(extractSuggestion(123), null)
})

test('fakeStorage 辅助可用', () => {
  const store = fakeStorage()
  store.setItem('a', 'b')
  assert.equal(store.getItem('a'), 'b')
})

test('T-18 标题“建议下一步”命中（包含匹配）', () => {
  const result = extractSuggestion('## 建议下一步\n执行 /speckit-analyze 做一致性体检。')
  assert.ok(result)
  assert.equal(result.text, '执行 /speckit-analyze 做一致性体检。')
})

test('T-19 标题“下一步建议”命中', () => {
  const result = extractSuggestion('### 下一步建议\n继续做发布准备。')
  assert.ok(result)
  assert.equal(result.text, '继续做发布准备。')
})

test('T-20 普通标题不误判', () => {
  assert.equal(extractSuggestion('## 总结\n本次完成了三件事。'), null)
  assert.equal(extractSuggestion('## 实现细节\n代码结构如下。'), null)
})
