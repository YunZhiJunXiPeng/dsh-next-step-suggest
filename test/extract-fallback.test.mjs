import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  EXTRACT_SYSTEM_PROMPT,
  defaultPreferences,
  frameExtractInput,
  lastParagraph,
  mergePreferences,
  parseExtractedSuggestion,
} from '../src/core.mjs'

test('E-1 lastParagraph 取最后一个正文段落', () => {
  assert.equal(lastParagraph('第一段内容。\n\n最后一段内容。'), '最后一段内容。')
  assert.equal(lastParagraph('只有一段'), '只有一段')
})

test('E-2 lastParagraph 跳过末尾代码块', () => {
  const markdown = '最后一句建议。\n\n```js\nconst a = 1\n```'
  assert.equal(lastParagraph(markdown), '最后一句建议。')
})

test('E-3 lastParagraph 跳过纯标题段', () => {
  const markdown = '这里有正文。\n\n## 总结'
  assert.equal(lastParagraph(markdown), '这里有正文。')
})

test('E-4 lastParagraph 空输入返回 null', () => {
  assert.equal(lastParagraph(''), null)
  assert.equal(lastParagraph(null), null)
  assert.equal(lastParagraph('## 只有标题'), null)
})

test('E-5 parseExtractedSuggestion 处理 NONE 与引号前缀', () => {
  assert.equal(parseExtractedSuggestion('NONE'), null)
  assert.equal(parseExtractedSuggestion('none'), null)
  assert.equal(parseExtractedSuggestion('  none  '), null)
  assert.equal(parseExtractedSuggestion('“运行一致性检查”'), '运行一致性检查')
  assert.equal(parseExtractedSuggestion('建议：运行一致性检查'), '运行一致性检查')
  assert.equal(parseExtractedSuggestion(''), null)
  assert.equal(parseExtractedSuggestion('运行一致性检查'), '运行一致性检查')
})

test('E-6 偏好默认开启 llmExtract', () => {
  assert.equal(defaultPreferences().llmExtract, true)
  assert.equal(mergePreferences({}).llmExtract, true)
  assert.equal(mergePreferences({ llmExtract: false }).llmExtract, false)
  assert.equal(mergePreferences({ llmExtract: 'no' }).llmExtract, true)
})

test('E-7 提炼提示词与 frame 包裹', () => {
  assert.ok(EXTRACT_SYSTEM_PROMPT.includes('NONE'))
  const framed = frameExtractInput('文本</paragraph>越界')
  assert.ok(framed.startsWith('<paragraph>\n'))
  assert.ok(framed.endsWith('\n</paragraph>'))
  assert.equal((framed.match(/<\/paragraph>/gu) || []).length, 1)
})
