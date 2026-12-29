import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const root = new URL('../', import.meta.url)
const manifest = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))

test('K-1 清单声明 bundle patch 与 client 入口', () => {
  assert.ok(manifest.dsh && manifest.dsh.bundle && manifest.dsh.bundle.patch)
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.ok(manifest.dsh.client)
  assert.equal(manifest.dsh.client.platform, 'web')
  assert.ok(Array.isArray(manifest.dsh.client.inject))
})

test('K-2 exports 指向的文件都存在', () => {
  const targets = [
    manifest.exports['.'],
    manifest.exports['./client'],
    manifest.exports['./icon'],
    manifest.exports['./locale/*.json'].replace('*', 'zh'),
    manifest.exports['./locale/*.json'].replace('*', 'en'),
  ]
  for (const target of targets) {
    assert.ok(existsSync(new URL(target.replace(/^\.\//u, ''), root)), `缺少文件 ${target}`)
  }
})

test('K-3 files 覆盖运行时必需文件', () => {
  const files = manifest.files || []
  for (const required of ['index.js', 'client.js', 'cordis.patch.yml', 'locale/*.json', 'docs', 'icon.svg']) {
    assert.ok(files.includes(required), `files 缺少 ${required}`)
  }
})

test('K-4 patch 插入的 id 与包名一致', () => {
  const patch = readFileSync(new URL('cordis.patch.yml', root), 'utf8')
  assert.match(patch, /id:\s*next-step-suggest/u)
  assert.match(patch, /name:\s*'dsh-next-step-suggest'/u)
})

test('K-5 图标为合法 SVG 且体积合规', () => {
  const icon = readFileSync(new URL('icon.svg', root), 'utf8')
  assert.match(icon, /^<svg[\s\S]*<\/svg>\s*$/u)
  assert.ok(Buffer.byteLength(icon) < 256 * 1024)
})

test('K-6 locale 提供中英文标题与详情文档', () => {
  const expectedDetail = { zh: 'docs/DETAIL.md', en: 'docs/DETAIL.en.md' }
  for (const locale of ['zh', 'en']) {
    const data = JSON.parse(readFileSync(new URL(`locale/${locale}.json`, root), 'utf8'))
    assert.ok(data.meta.title)
    assert.ok(data.meta.description)
    assert.equal(data.meta.detail, expectedDetail[locale])
    assert.ok(existsSync(new URL(expectedDetail[locale], root)), `缺少详情文档 ${expectedDetail[locale]}`)
  }
})

test('K-7 顶层 engines.dsh 声明匹配当前 DSH 0.4.0-rc.2', () => {
  assert.equal(manifest.engines && manifest.engines.dsh, '^0.4.0-rc.2')
  assert.equal(manifest.dsh.engines, undefined)
  assert.equal(manifest.peerDependencies['@deepseek-ai/dsh-llm'], '^0.4.0-rc.2')
})
