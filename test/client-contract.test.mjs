import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

/** 最小 React 替身：工厂执行与 apply 调用都不需要真实渲染。 */
function fakeReact() {
  const noop = () => {}
  const React = {
    createElement: noop,
    Fragment: 'Fragment',
    useState: () => [undefined, noop],
    useEffect: noop,
    useMemo: () => undefined,
    useRef: () => ({ current: undefined }),
    useCallback: (fn) => fn,
  }
  return React
}

test('C-1 client.js 向模块加载器注册正确 id', () => {
  const sandbox = { __ModuleLoader__: { config: null, load(config) { this.config = config } } }
  // eslint-disable-next-line no-new-func
  new Function('window', 'require', source)(sandbox, fakeReact)
  assert.ok(sandbox.__ModuleLoader__.config)
  assert.equal(sandbox.__ModuleLoader__.config.id, 'dsh-next-step-suggest')
  assert.equal(typeof sandbox.__ModuleLoader__.config.factory, 'function')
})

test('C-2 factory 返回带 slots 注入的插件对象', () => {
  const sandbox = { __ModuleLoader__: { config: null, load(config) { this.config = config } } }
  // eslint-disable-next-line no-new-func
  new Function('window', 'require', source)(sandbox, fakeReact)
  const plugin = sandbox.__ModuleLoader__.config.factory(fakeReact)
  assert.deepEqual(plugin.inject, ['slots'])
  assert.equal(typeof plugin.apply, 'function')
})

test('C-3 apply 注册到 conversation.input.dock 且 id/order 正确', () => {
  const sandbox = { __ModuleLoader__: { config: null, load(config) { this.config = config } } }
  // eslint-disable-next-line no-new-func
  new Function('window', 'require', source)(sandbox, fakeReact)
  const plugin = sandbox.__ModuleLoader__.config.factory(fakeReact)

  const events = []
  const ctx = {
    slots: {
      inject(name, callback) {
        events.push(['inject', name])
        return callback()
      },
      register(options, component) {
        events.push(['register', options, component])
        return () => {}
      },
    },
  }
  plugin.apply(ctx)

  assert.deepEqual(events[0], ['inject', 'conversation.input.dock'])
  assert.equal(events[1][0], 'register')
  assert.equal(events[1][1].name, 'conversation.input.dock')
  assert.equal(events[1][1].id, 'next-step-suggest')
  assert.equal(events[1][1].order, 20)
  assert.equal(typeof events[1][2], 'function')
})

test('C-4 组件在标准 Props 缺失时安全返回 null', () => {
  const sandbox = { __ModuleLoader__: { config: null, load(config) { this.config = config } } }
  // eslint-disable-next-line no-new-func
  new Function('window', 'require', source)(sandbox, fakeReact)
  const plugin = sandbox.__ModuleLoader__.config.factory(fakeReact)

  let component = null
  plugin.apply({
    slots: {
      inject(name, callback) { return callback() },
      register(options, registered) { component = registered },
    },
  })
  assert.equal(component({}), null)
  assert.equal(component({ useConversation: () => null }), null)
})
