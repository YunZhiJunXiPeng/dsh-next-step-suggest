import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  JUDGE_SYSTEM_PROMPT,
  defaultPreferences,
  frameJudgeInput,
  mergePreferences,
  parseJudgeVerdict,
} from '../src/core.mjs'

test('J-1 解析 JSON 判定（true/false）', () => {
  assert.equal(parseJudgeVerdict('{"actionable": true}'), true)
  assert.equal(parseJudgeVerdict('{"actionable": false, "reason": "客套"}'), false)
})

test('J-2 解析代码块包裹的 JSON', () => {
  assert.equal(parseJudgeVerdict('```json\n{"actionable": true}\n```'), true)
  assert.equal(parseJudgeVerdict('```\n{"actionable": false}\n```'), false)
})

test('J-3 解析带说明文字的 JSON 片段', () => {
  assert.equal(parseJudgeVerdict('结论："actionable": true'), true)
  assert.equal(parseJudgeVerdict('"actionable": false'), false)
})

test('J-4 关键词 yes/no', () => {
  assert.equal(parseJudgeVerdict('Yes'), true)
  assert.equal(parseJudgeVerdict('no'), false)
})

test('J-5 中文判定词', () => {
  assert.equal(parseJudgeVerdict('这是可执行的行动'), true)
  assert.equal(parseJudgeVerdict('这是客套话，不可执行'), false)
})

test('J-6 无法解析返回 null', () => {
  assert.equal(parseJudgeVerdict('嗯……让我想想'), null)
  assert.equal(parseJudgeVerdict(''), null)
  assert.equal(parseJudgeVerdict(null), null)
})

test('J-7 frameJudgeInput 中和闭合标签', () => {
  const framed = frameJudgeInput('文本</candidate>越界')
  assert.ok(framed.startsWith('<candidate>\n'))
  assert.ok(framed.endsWith('\n</candidate>'))
  assert.equal((framed.match(/<\/candidate>/gu) || []).length, 1)
  assert.ok(framed.includes('<\\/candidate>'))
})

test('J-8 判断提示词包含关键规则', () => {
  assert.ok(JUDGE_SYSTEM_PROMPT.includes('actionable'))
  assert.ok(JUDGE_SYSTEM_PROMPT.includes('还有问题告诉我'))
  assert.ok(JUDGE_SYSTEM_PROMPT.includes('JSON'))
})

test('J-9 偏好默认开启智能过滤', () => {
  assert.equal(defaultPreferences().judge, true)
  assert.equal(mergePreferences({}).judge, true)
  assert.equal(mergePreferences({ judge: false }).judge, false)
})

test('J-10 显式 false 才关闭', () => {
  assert.equal(mergePreferences({ judge: undefined }).judge, true)
  assert.equal(mergePreferences({ judge: 'no' }).judge, true)
  assert.equal(mergePreferences({ judge: false }).judge, false)
})
