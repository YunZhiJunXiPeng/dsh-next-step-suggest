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
    useSyncExternalStore: (subscribe, getSnapshot) => getSnapshot(),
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

test('C-3 apply 注册 dock 与工具栏入口', () => {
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

  const registrations = events.filter((entry) => entry[0] === 'register')
  assert.equal(registrations.length, 2)

  const dock = registrations.find((entry) => entry[1].name === 'conversation.input.dock')
  assert.ok(dock)
  assert.equal(dock[1].id, 'next-step-suggest')
  assert.equal(dock[1].order, 20)
  assert.equal(typeof dock[2], 'function')

  const trigger = registrations.find((entry) => entry[1].name === 'conversation.input.right')
  assert.ok(trigger)
  assert.equal(trigger[1].id, 'next-step-trigger')
  assert.equal(typeof trigger[2], 'function')
})

test('C-4 组件在标准 Props 缺失时安全返回 null', () => {
  const sandbox = { __ModuleLoader__: { config: null, load(config) { this.config = config } } }
  // eslint-disable-next-line no-new-func
  new Function('window', 'require', source)(sandbox, fakeReact)
  const plugin = sandbox.__ModuleLoader__.config.factory(fakeReact)

  const components = {}
  plugin.apply({
    slots: {
      inject(name, callback) {
        return callback()
      },
      register(options, registered) {
        components[options.name] = registered
      },
    },
  })
  const dock = components['conversation.input.dock']
  assert.equal(dock({}), null)
  assert.equal(dock({ useConversation: () => null }), null)
})

test('C-5 客户端不再读取已移除的 ChatSnapshot.legacy', () => {
  assert.equal(source.includes('chat.legacy'), false)
  assert.equal(source.includes('visibleChatNodes(chat)'), true)
})
