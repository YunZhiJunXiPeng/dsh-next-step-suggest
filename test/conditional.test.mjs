import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  DEFAULT_TRIGGER_PATTERNS,
  extractConditionalSuggestion,
  extractSuggestion,
  normalizePatterns,
} from '../src/core.mjs'

test('Q-1 无标题时从结尾条件句提取', () => {
  const markdown = '这是一段普通回答。\n\n如果你想继续，可以让我生成报告。'
  const result = extractSuggestion(markdown)
  assert.ok(result)
  assert.equal(result.text, '如果你想继续，可以让我生成报告。')
  assert.equal(result.conditional, true)
  assert.equal(result.heading, '')
})

test('Q-2 有标题时标题优先，条件句被忽略', () => {
  const markdown = '如果你想继续，可以让我生成报告。\n\n## 下一步\n运行实现'
  const result = extractSuggestion(markdown)
  assert.ok(result)
  assert.equal(result.text, '运行实现')
  assert.equal(result.heading, '## 下一步')
  assert.equal(result.conditional, undefined)
})

test('Q-3 无任何触发词时返回 null', () => {
  assert.equal(extractSuggestion('这是一段普通回答，没有建议。'), null)
})

test('Q-4 多句命中取最后一句', () => {
  const markdown = '如果你想了解详情，可以继续问我。假如你想看数据，我可以导出。'
  const result = extractSuggestion(markdown)
  assert.ok(result)
  assert.equal(result.text, '假如你想看数据，我可以导出。')
})

test('Q-5 代码块内的条件句不提取', () => {
  const markdown = '```\n如果你想继续，执行这段代码\n```'
  assert.equal(extractConditionalSuggestion(markdown), null)
  assert.equal(extractSuggestion(markdown), null)
})

test('Q-6 引用块内的条件句不提取', () => {
  const markdown = '> 如果你想继续，可以这样\n\n没有任何建议。'
  assert.equal(extractConditionalSuggestion(markdown), null)
})

test('Q-7 自定义触发词生效', () => {
  const markdown = '要不你帮我整理一下。'
  assert.ok(extractConditionalSuggestion(markdown, ['要不你']))
  assert.equal(extractConditionalSuggestion(markdown, ['如果你想']), null)
})

test('Q-8 空触发词回退默认列表', () => {
  assert.deepEqual(normalizePatterns([]), [...DEFAULT_TRIGGER_PATTERNS])
  assert.deepEqual(normalizePatterns(['']) , [...DEFAULT_TRIGGER_PATTERNS])
  assert.deepEqual(normalizePatterns(['要不你']), ['要不你'])
})

test('Q-9 条件句出现在较早段落时不提取', () => {
  const markdown = '如果你想继续，可以让我生成报告。\n\n第一段补充说明。\n\n第二段补充说明。\n\n结尾是普通陈述。'
  assert.equal(extractConditionalSuggestion(markdown), null)
})

test('Q-10 英文触发词大小写不敏感', () => {
  const markdown = 'If you want, I can export the data.'
  const result = extractConditionalSuggestion(markdown)
  assert.ok(result)
  assert.match(result, /If you want/u)
})

test('Q-11 标题段落为空时回退条件句', () => {
  const markdown = '## 下一步\n# 总结\n如果你想继续，可以让我生成报告。'
  const result = extractSuggestion(markdown)
  assert.ok(result)
  assert.equal(result.conditional, true)
})

test('Q-12 宽松条件句「如果…回我」命中', () => {
  const markdown = '如果看图后更喜欢 B，回我一句「用钱袋」，我就把图标换掉。'
  const result = extractConditionalSuggestion(markdown)
  assert.ok(result)
  assert.match(result, /用钱袋/u)
})

test('Q-13 普通陈述不误判', () => {
  assert.equal(extractConditionalSuggestion('这个功能已经完成，没有问题。'), null)
  assert.equal(extractConditionalSuggestion('如果失败会返回 500 错误。'), null)
})
