/**
 * 极简构建脚本：把 src/core.mjs 与 src/client.mjs 拼接成自包含的 client.js。
 * 无第三方依赖；运行：node build.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))

const core = readFileSync(join(here, 'src', 'core.mjs'), 'utf8')
const client = readFileSync(join(here, 'src', 'client.mjs'), 'utf8')

/** 去掉 ESM 导出关键字，让代码成为工厂函数内的普通声明。 */
function stripExports(source) {
  return source.replace(/^export\s+(?=(?:const|let|var|function|class)\b)/gmu, '')
}

/** 去掉行首 import 语句（本构建不使用跨文件 import）。 */
function stripImports(source) {
  return source.replace(/^import\s[^\n]*\n/gmu, '')
}

const body = `${stripImports(stripExports(core))}\n${stripImports(stripExports(client))}`

const output = `/* 本文件由 build.mjs 自动生成，请编辑 src/ 下的源码后重新运行 node build.mjs。 */
window.__ModuleLoader__.load({
  id: 'dsh-next-step-suggest',
  factory(require) {
${body}
    return { inject: ['slots'], apply }
  },
})
`

writeFileSync(join(here, 'client.js'), output, 'utf8')
console.log('client.js 已生成：', output.length, '字节')
