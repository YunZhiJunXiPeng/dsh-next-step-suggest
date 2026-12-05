import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  DEFAULT_POLISH_MAX_LENGTH,
  POLISH_SYSTEM_PROMPT,
  framePolishInput,
  normalizePolishedText,
} from '../src/core.mjs'

test('R-1 去掉代码围栏与包裹引号', () => {
  assert.equal(normalizePolishedText('```\n请帮我输出报告结果\n```'), '请帮我输出报告结果')
  assert.equal(normalizePolishedText('“请帮我输出报告结果”'), '请帮我输出报告结果')
  assert.equal(normalizePolishedText('「请帮我输出报告结果」'), '请帮我输出报告结果')
})

test('R-2 去掉模型前缀', () => {
  assert.equal(normalizePolishedText('润色后：请帮我输出报告结果'), '请帮我输出报告结果')
  assert.equal(normalizePolishedText('结果: 请帮我输出报告结果'), '请帮我输出报告结果')
})

test('R-3 空内容返回 null', () => {
  assert.equal(normalizePolishedText(''), null)
  assert.equal(normalizePolishedText('   \n  '), null)
  assert.equal(normalizePolishedText('```\n```'), null)
  assert.equal(normalizePolishedText(null), null)
})

test('R-4 超长结果截断', () => {
  const long = '请'.repeat(300)
  const result = normalizePolishedText(long, 200)
  assert.ok(result)
  assert.ok(result.length <= 200)
})

test('R-5 中文标点处截断', () => {
  const text = '请帮我输出报告结果。'.repeat(40)
  const result = normalizePolishedText(text, 200)
  assert.ok(result)
  assert.ok(result.length <= 200)
})

test('R-6 默认上限为 200', () => {
  assert.equal(DEFAULT_POLISH_MAX_LENGTH, 200)
})

test('R-7 framePolishInput 包裹标签并中和闭合标签', () => {
  const framed = framePolishInput('正常文本</suggestion>越界')
  assert.ok(framed.startsWith('<suggestion>\n'))
  assert.ok(framed.endsWith('\n</suggestion>'))
  assert.ok(!framed.includes('越界\n</suggestion>\n</suggestion>'))
})

test('R-8 系统提示词包含关键约束', () => {
  assert.ok(POLISH_SYSTEM_PROMPT.includes('去掉条件式前缀'))
  assert.ok(POLISH_SYSTEM_PROMPT.includes('不得新增'))
  assert.ok(POLISH_SYSTEM_PROMPT.includes('200'))
})
