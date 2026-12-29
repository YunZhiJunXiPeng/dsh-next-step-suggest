/**
 * 「自动下一步建议」客户端实现。
 * 本文件由 build.mjs 与 core.mjs 拼接进 client.js 的工厂函数内，
 * 因此不得包含 import 语句；React 通过 require('react') 取得。
 */

const React = require('react')
const { useCallback, useEffect, useMemo, useRef, useState } = React
const h = React.createElement

const STYLE_ID = 'dss-next-step-style'

const CSS = `
.dss-dock { margin: 0 0 8px; font-size: 12px; line-height: 1.5; }
.dss-bar {
  display: flex; align-items: center; gap: 8px;
  padding: 6px 10px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.28));
  border-radius: var(--dsw-radius-md, 8px);
  background: var(--dsw-alias-bg-module-platform, rgba(127,127,127,0.08));
  color: var(--dsw-alias-label-primary, inherit);
  flex-wrap: wrap;
}
.dss-badge { flex: none; font-size: 12px; }
.dss-text { flex: 1 1 220px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dss-summary { color: var(--dsw-alias-label-secondary, inherit); }
.dss-actions { display: flex; align-items: center; gap: 6px; margin-left: auto; }
.dss-btn {
  appearance: none; border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.32));
  background: transparent; color: inherit; cursor: pointer;
  border-radius: var(--dsw-radius-sm, 6px); padding: 2px 8px; font-size: 12px; line-height: 20px;
}
.dss-btn:hover { background: var(--dsw-alias-bg-overlay, rgba(127,127,127,0.12)); }
.dss-btn-primary {
  border-color: var(--dsw-alias-border-accent, var(--dsw-alias-border-l1, rgba(127,127,127,0.32)));
  background: var(--dsw-alias-bg-accent, rgba(59,130,246,0.14));
}
.dss-btn-ghost { border-color: transparent; }
.dss-settings {
  margin-top: 6px; padding: 10px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.28));
  border-radius: var(--dsw-radius-md, 8px);
  background: var(--dsw-alias-bg-module-platform, rgba(127,127,127,0.08));
  display: grid; gap: 8px;
}
.dss-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dss-row > span { flex: 0 0 auto; color: var(--dsw-alias-label-secondary, inherit); }
.dss-row input[type="text"], .dss-row input[type="number"] {
  flex: 1 1 160px; min-width: 0;
  border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.32));
  border-radius: var(--dsw-radius-sm, 6px);
  background: var(--dsw-alias-bg-layer-1, transparent);
  color: inherit; padding: 3px 6px; font-size: 12px;
}
.dss-row select {
  border: 1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.32));
  border-radius: var(--dsw-radius-sm, 6px);
  background: var(--dsw-alias-bg-layer-1, transparent);
  color: inherit; padding: 3px 6px; font-size: 12px;
}
.dss-settings-actions { display: flex; gap: 6px; justify-content: flex-end; }
.dss-model {
  margin-top: 4px; padding-top: 8px;
  border-top: 1px dashed var(--dsw-alias-border-l1, rgba(127,127,127,0.28));
  display: grid; gap: 8px;
}
.dss-model-title { font-weight: 600; color: var(--dsw-alias-label-primary, inherit); }
.dss-test-ok { color: var(--dsw-alias-label-success, #16a34a); }
.dss-test-fail { color: var(--dsw-alias-label-danger, #dc2626); }
.dss-gear {
  appearance: none; border: none; background: transparent; color: inherit; cursor: pointer;
  width: 26px; height: 26px; padding: 0;
  display: inline-flex; align-items: center; justify-content: center;
  border-radius: var(--dsw-radius-sm, 6px);
}
.dss-gear:hover { background: var(--dsw-alias-bg-overlay, rgba(127,127,127,0.12)); }
.dss-icon { display: block; }
`

/** 把样式表插入文档（插件加载时注入，卸载时移除），保证工具栏图标也有样式。 */
function installStyles() {
  if (typeof document === 'undefined' || !document.head) return () => {}
  const style = document.createElement('style')
  style.setAttribute('data-dss-next-step', STYLE_ID)
  style.textContent = CSS
  document.head.appendChild(style)
  return () => {
    style.remove()
  }
}

/** 设置面板的全局开关。 */
const settingsStore = {
  open: false,
  listeners: new Set(),
  subscribe(listener) {
    settingsStore.listeners.add(listener)
    return () => {
      settingsStore.listeners.delete(listener)
    }
  },
  get() {
    return settingsStore.open
  },
  set(value) {
    settingsStore.open = value
    for (const listener of settingsStore.listeners) listener()
  },
}

/** 订阅设置开关。 */
function useSettingsOpen() {
  return React.useSyncExternalStore(settingsStore.subscribe, settingsStore.get, settingsStore.get)
}

/** 手动触发信号：点击工具栏图标时递增，让 Dock 强制从最近一条回答提取建议。 */
const manualTriggerStore = {
  version: 0,
  listeners: new Set(),
  subscribe(listener) {
    manualTriggerStore.listeners.add(listener)
    return () => {
      manualTriggerStore.listeners.delete(listener)
    }
  },
  get() {
    return manualTriggerStore.version
  },
  bump() {
    manualTriggerStore.version += 1
    for (const listener of manualTriggerStore.listeners) listener()
  },
}

/** 订阅手动触发信号。 */
function useManualTrigger() {
  return React.useSyncExternalStore(
    manualTriggerStore.subscribe,
    manualTriggerStore.get,
    manualTriggerStore.get,
  )
}

/** 工具栏图标：热饮杯（杯子 + 把手 + 三条热气，22px）。换图标时只改这个常量即可。 */
const TRIGGER_ICON = {
  viewBox: '0 0 24 24',
  size: 22,
  elements: [
    {
      tag: 'path',
      d: 'M4 9h12v6.5c0 2.2-1.6 4-3.8 4H7.8C5.6 19.5 4 17.7 4 15.5z',
      fill: '#D4AF37',
      stroke: '#6B4E12',
      'stroke-width': 1.4,
      'stroke-linejoin': 'round',
    },
    {
      tag: 'path',
      d: 'M16 10.5h1.6a2.8 2.8 0 0 1 0 5.6H16',
      fill: 'none',
      stroke: '#6B4E12',
      'stroke-width': 1.4,
      'stroke-linecap': 'round',
    },
    {
      tag: 'path',
      d: 'M7 7.4c0-1.1 1-1.4 1-2.5M9.7 7.4c0-1.1 1-1.4 1-2.5M12.4 7.4c0-1.1 1-1.4 1-2.5',
      fill: 'none',
      stroke: '#6B4E12',
      'stroke-width': 1.1,
      'stroke-linecap': 'round',
    },
  ],
}

/** 渲染工具栏图标。 */
function TriggerIcon() {
  return h(
    'svg',
    {
      viewBox: TRIGGER_ICON.viewBox,
      width: TRIGGER_ICON.size,
      height: TRIGGER_ICON.size,
      'aria-hidden': true,
      focusable: false,
      className: 'dss-icon',
    },
    TRIGGER_ICON.elements.map(({ tag, ...rest }, index) => h(tag, { key: index, ...rest })),
  )
}

/** 常驻在输入框工具栏的入口：点击后立即从最近一条回答里找建议。 */
function TriggerButton() {
  return h(
    'button',
    {
      type: 'button',
      className: 'dss-gear',
      title: '立即从最近一条回答中查找下一步建议',
      'aria-label': '立即从最近一条回答中查找下一步建议',
      onClick: (event) => {
        event.preventDefault()
        manualTriggerStore.bump()
      },
    },
    h(TriggerIcon, null),
  )
}

/** 请求宿主润色一条建议；失败时抛出可读错误。 */
async function requestPolish(text, sessionId, signal, model) {
  const response = await fetch('/next-step/polish', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text, sessionId, model }),
    signal,
  })
  let data = null
  try {
    data = await response.json()
  } catch {
    data = null
  }
  if (!response.ok || !data || data.ok !== true || typeof data.text !== 'string' || data.text === '') {
    throw new Error((data && data.message) || `润色失败（HTTP ${response.status}）`)
  }
  return data.text
}

/** 请求宿主判断候选是否为可执行的下一步行动；失败时抛出可读错误。 */
async function requestJudge(text, sessionId, signal, model) {
  const response = await fetch('/next-step/judge', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text, sessionId, model }),
    signal,
  })
  let data = null
  try {
    data = await response.json()
  } catch {
    data = null
  }
  if (!response.ok || !data || data.ok !== true || typeof data.actionable !== 'boolean') {
    throw new Error((data && data.message) || `判断失败（HTTP ${response.status}）`)
  }
  return data.actionable
}

/** 请求宿主用大模型从最后一段提炼下一步建议；返回 string | null；失败抛出可读错误。 */
async function requestExtract(text, sessionId, signal, model) {
  const response = await fetch('/next-step/extract', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text, sessionId, model }),
    signal,
  })
  let data = null
  try {
    data = await response.json()
  } catch {
    data = null
  }
  if (!response.ok || !data || data.ok !== true) {
    throw new Error((data && data.message) || `提炼失败（HTTP ${response.status}）`)
  }
  return typeof data.suggestion === 'string' && data.suggestion.trim() !== ''
    ? data.suggestion.trim()
    : null
}

/** 设置面板：开关、模式、关键词、长度上限。 */
function SettingsPanel(props) {
  const { preferences, sessionScoped, canScopeSession, onSave, onClearOverride, onClose } = props
  const [enabled, setEnabled] = useState(preferences.enabled)
  const [mode, setMode] = useState(preferences.mode)
  const [keywords, setKeywords] = useState(preferences.keywords.join('，'))
  const [maxLength, setMaxLength] = useState(String(preferences.maxLength))
  const [escDismiss, setEscDismiss] = useState(preferences.escDismiss)
  const [polish, setPolish] = useState(preferences.polish)
  const [judge, setJudge] = useState(preferences.judge)
  const [llmExtract, setLlmExtract] = useState(preferences.llmExtract)
  const [patterns, setPatterns] = useState(preferences.patterns.join('，'))
  const [onlySession, setOnlySession] = useState(sessionScoped)
  const [modelMode, setModelMode] = useState(preferences.model.mode)
  const [baseURL, setBaseURL] = useState(preferences.model.baseURL)
  const [apiKey, setApiKey] = useState(preferences.model.apiKey)
  const [modelName, setModelName] = useState(preferences.model.model)
  const [testing, setTesting] = useState(false)
  const [testState, setTestState] = useState(null)

  const runTest = async () => {
    setTesting(true)
    setTestState(null)
    try {
      const response = await fetch('/next-step/test-model', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: { mode: 'custom', baseURL, apiKey, model: modelName } }),
      })
      const data = await response.json().catch(() => null)
      setTestState(data && typeof data === 'object' ? data : { ok: false, error: '无法解析响应' })
    } catch (error) {
      setTestState({ ok: false, error: String(error) })
    } finally {
      setTesting(false)
    }
  }

  const submit = (event) => {
    event.preventDefault()
    const list = String(keywords)
      .split(/[,，\n]/u)
      .map((item) => item.trim())
      .filter(Boolean)
    const patternList = String(patterns)
      .split(/[,，\n]/u)
      .map((item) => item.trim())
      .filter(Boolean)
    onSave({
      enabled,
      mode,
      keywords: list,
      maxLength: Number(maxLength) || DEFAULT_MAX_LENGTH,
      escDismiss,
      polish,
      judge,
      llmExtract,
      patterns: patternList,
      model: { mode: modelMode, baseURL, apiKey, model: modelName },
    }, onlySession && canScopeSession ? 'session' : 'global')
  }

  return h(
    'form',
    { className: 'dss-settings', onSubmit: submit },
    h(
      'label',
      { className: 'dss-row' },
      h('input', {
        type: 'checkbox',
        checked: enabled,
        onChange: (event) => setEnabled(event.target.checked),
      }),
      h('span', null, '启用自动建议'),
    ),
    h(
      'label',
      { className: 'dss-row' },
      h('input', {
        type: 'checkbox',
        checked: escDismiss,
        onChange: (event) => setEscDismiss(event.target.checked),
      }),
      h('span', null, '按 Esc 忽略已填入的建议'),
    ),
    h(
      'label',
      { className: 'dss-row' },
      h('input', {
        type: 'checkbox',
        checked: polish,
        onChange: (event) => setPolish(event.target.checked),
      }),
      h('span', null, '润色下一步建议（使用当前模型，会消耗 token）'),
    ),
    h(
      'label',
      { className: 'dss-row' },
      h('input', {
        type: 'checkbox',
        checked: judge,
        onChange: (event) => setJudge(event.target.checked),
      }),
      h('span', null, '智能过滤非行动话术（大模型判断，会消耗 token）'),
    ),
    h(
      'label',
      { className: 'dss-row' },
      h('input', {
        type: 'checkbox',
        checked: llmExtract,
        onChange: (event) => setLlmExtract(event.target.checked),
      }),
      h('span', null, '手动点击时用大模型提炼最后一段（会消耗 token）'),
    ),
    h(
      'label',
      { className: 'dss-row' },
      h('span', null, '填入方式'),
      h(
        'select',
        { value: mode, onChange: (event) => setMode(event.target.value) },
        h('option', { value: 'auto' }, '自动填入空输入框'),
        h('option', { value: 'hint-only' }, '仅提示，不自动填入'),
      ),
    ),
    h(
      'label',
      { className: 'dss-row' },
      h('span', null, '识别关键词（逗号分隔）'),
      h('input', {
        type: 'text',
        value: keywords,
        onChange: (event) => setKeywords(event.target.value),
      }),
    ),
    h(
      'label',
      { className: 'dss-row' },
      h('span', null, '条件句触发词（逗号分隔）'),
      h('input', {
        type: 'text',
        value: patterns,
        onChange: (event) => setPatterns(event.target.value),
      }),
    ),
    h(
      'label',
      { className: 'dss-row' },
      h('span', null, '文本上限'),
      h('input', {
        type: 'number',
        min: 1,
        max: 4000,
        value: maxLength,
        onChange: (event) => setMaxLength(event.target.value),
      }),
    ),
    h(
      'div',
      { className: 'dss-model' },
      h('div', { className: 'dss-model-title' }, '润色模型'),
      h(
        'label',
        { className: 'dss-row' },
        h('span', null, '模型来源'),
        h(
          'select',
          { value: modelMode, onChange: (event) => setModelMode(event.target.value) },
          h('option', { value: 'host' }, '宿主当前模型'),
          h('option', { value: 'custom' }, '自定义模型（可用经济型）'),
        ),
      ),
      modelMode === 'custom'
        && h(
          React.Fragment,
          null,
          h(
            'label',
            { className: 'dss-row' },
            h('span', null, 'Base URL'),
            h('input', {
              type: 'text',
              value: baseURL,
              placeholder: 'https://api.deepseek.com/v1',
              onChange: (event) => setBaseURL(event.target.value),
            }),
          ),
          h(
            'label',
            { className: 'dss-row' },
            h('span', null, 'API Key'),
            h('input', {
              type: 'password',
              value: apiKey,
              placeholder: 'sk-...',
              onChange: (event) => setApiKey(event.target.value),
            }),
          ),
          h(
            'label',
            { className: 'dss-row' },
            h('span', null, '模型名'),
            h('input', {
              type: 'text',
              value: modelName,
              placeholder: POLISH_MODEL_EXAMPLES.join(' / '),
              onChange: (event) => setModelName(event.target.value),
            }),
          ),
          h(
            'div',
            { className: 'dss-row' },
            h(
              'button',
              { type: 'button', className: 'dss-btn', onClick: runTest, disabled: testing },
              testing ? '测试中…' : '测试连接',
            ),
            testState
              && h(
                'span',
                { className: testState.ok ? 'dss-test-ok' : 'dss-test-fail' },
                testState.ok
                  ? `连接成功（${testState.elapsedMs} ms，${testState.model}）`
                  : `失败：${testState.error}`,
              ),
          ),
        ),
    ),
    h(
      'label',
      { className: 'dss-row' },
      h('input', {
        type: 'checkbox',
        checked: onlySession,
        disabled: !canScopeSession,
        onChange: (event) => setOnlySession(event.target.checked),
      }),
      h('span', null, '仅对当前会话生效'),
    ),
    sessionScoped
      && h(
        'div',
        { className: 'dss-settings-actions' },
        h('button', { type: 'button', className: 'dss-btn', onClick: onClearOverride }, '清除本会话覆盖'),
      ),
    h(
      'div',
      { className: 'dss-settings-actions' },
      h('button', { type: 'submit', className: 'dss-btn dss-btn-primary' }, '保存'),
      h('button', { type: 'button', className: 'dss-btn', onClick: onClose }, '关闭'),
    ),
  )
}

/** 真正的会话级组件：只在标准 Props 齐全时渲染。 */
function DockInner(props) {
  const { useConversation, useInput, inputActions } = props
  const sessionId = props.sessionId
    || (props.session && (props.session.id || props.session.sessionId))
    || undefined
  const chat = useConversation((state) => state.views.get('chat'))
  const draft = useInput((state) => state.draft)

  const [preferences, setPreferences] = useState(() => loadPreferences(undefined, sessionId))
  const [sessionScoped, setSessionScoped] = useState(() => hasSessionOverride(undefined, sessionId))
  const [pending, setPending] = useState(null)
  const manualTrigger = useManualTrigger()

  const timeline = chat ? chat.timeline : undefined

  // DSH 0.3.0-rc.2 起 ChatSnapshot.legacy 被移除：按 order 读取按键索引的可见节点。
  const lastAssistant = useMemo(() => findLastAssistant(visibleChatNodes(chat)), [chat])
  const turnClosed = useMemo(() => {
    if (!lastAssistant || !timeline || typeof timeline.turns.get !== 'function') return false
    const turn = timeline.turns.get(lastAssistant.turn)
    return Boolean(turn && turn.status === 'closed')
  }, [lastAssistant, timeline])

  const handledSeqRef = useRef(-1)
  const dismissedSeqRef = useRef(-1)
  const filledRef = useRef(null)
  const draftRef = useRef(draft)
  const polishAbortRef = useRef(null)

  useEffect(() => {
    draftRef.current = draft
  }, [draft])

  // 把一条建议写入草稿（或仅提示），沿用“草稿非空不覆盖”的规则。
  const fillEntry = useCallback((entry, text, flags) => {
    const summary = suggestionSummary(text)
    if (
      preferences.mode === 'auto'
      && draftRef.current === ''
      && inputActions
      && typeof inputActions.setDraft === 'function'
    ) {
      try {
        inputActions.setDraft(text)
        filledRef.current = { seq: entry.seq, text }
        setPending({ ...entry, text, summary, filled: true, ...flags })
        return
      } catch {
        // 降级为只提示
      }
    }
    setPending({ ...entry, text, summary, filled: false, ...flags })
  }, [preferences.mode, inputActions])

  // 自动识别与填入：仅在功能开启、轮次结束、且该节点未处理过时执行一次。
  useEffect(() => {
    if (!preferences.enabled) return
    if (!lastAssistant || !turnClosed) return
    if (lastAssistant.seq <= handledSeqRef.current) return
    if (dismissedSeqRef.current === lastAssistant.seq) return

    let result = null
    try {
      result = extractSuggestion(assistantText(lastAssistant), {
        keywords: preferences.keywords,
        maxLength: preferences.maxLength,
        patterns: preferences.patterns,
      })
    } catch {
      return
    }
    if (!result) return

    handledSeqRef.current = lastAssistant.seq
    const entry = {
      seq: lastAssistant.seq,
      turn: lastAssistant.turn,
      text: result.text,
    }

    // 判断之后的流程：可选润色，然后填入。
    const continueFlow = () => {
      if (!preferences.polish) {
        fillEntry(entry, result.text, {})
        return
      }
      const controller = new AbortController()
      polishAbortRef.current = controller
      setPending({ ...entry, summary: suggestionSummary(result.text), phase: 'polishing' })
      requestPolish(result.text, sessionId, controller.signal, preferences.model)
        .then((polished) => {
          if (controller.signal.aborted) return
          polishAbortRef.current = null
          fillEntry(entry, polished, { polished: true, polishFailed: false })
        })
        .catch(() => {
          if (controller.signal.aborted) return
          polishAbortRef.current = null
          fillEntry(entry, result.text, { polished: false, polishFailed: true })
        })
    }

    // 智能过滤（默认开启）：先判断是否为可执行的下一步行动；非行动静默丢弃。
    if (preferences.judge === false) {
      continueFlow()
      return
    }
    const judgeController = new AbortController()
    polishAbortRef.current = judgeController
    setPending({ ...entry, summary: suggestionSummary(result.text), phase: 'judging' })
    requestJudge(result.text, sessionId, judgeController.signal, preferences.model)
      .then((actionable) => {
        if (judgeController.signal.aborted) return
        polishAbortRef.current = null
        if (actionable === false) {
          setPending(null)
          return
        }
        continueFlow()
      })
      .catch(() => {
        // 判断失败：fail-open，按原流程继续。
        if (judgeController.signal.aborted) return
        polishAbortRef.current = null
        continueFlow()
      })
  }, [lastAssistant, turnClosed, preferences, inputActions, sessionId, fillEntry])

  // 组件卸载（会话切换）时取消进行中的润色请求。
  useEffect(() => () => {
    if (polishAbortRef.current) {
      polishAbortRef.current.abort()
      polishAbortRef.current = null
    }
  }, [])

  // 草稿被清空（发送或手动删除）后，视为已使用/放弃，同一轮不再补回。
  useEffect(() => {
    const filled = filledRef.current
    if (!filled) return
    if (draft !== '') return
    dismissedSeqRef.current = filled.seq
    filledRef.current = null
    setPending((current) => (current && current.filled ? null : current))
  }, [draft])

  const handleIgnore = useCallback(() => {
    const current = pending
    if (!current) return
    if (polishAbortRef.current) {
      polishAbortRef.current.abort()
      polishAbortRef.current = null
    }
    const filled = filledRef.current
    if (
      current.filled
      && filled
      && draftRef.current === filled.text
      && inputActions
      && typeof inputActions.setDraft === 'function'
    ) {
      try {
        inputActions.setDraft('')
      } catch {
        // 静默
      }
    }
    dismissedSeqRef.current = current.seq
    filledRef.current = null
    setPending(null)
  }, [pending, inputActions])

  const handleFill = useCallback(() => {
    const current = pending
    if (!current) return
    if (!inputActions || typeof inputActions.setDraft !== 'function') return
    try {
      inputActions.setDraft(current.text)
      filledRef.current = { seq: current.seq, text: current.text }
      setPending({ ...current, filled: true })
    } catch {
      // 静默
    }
  }, [pending, inputActions])

  const handleSaveSettings = useCallback((next, scope) => {
    savePreferences(undefined, next, { scope, sessionId })
    setPreferences(mergePreferences(next))
    setSessionScoped(scope === 'session')
    settingsStore.set(false)
  }, [sessionId])

  const handleClearOverride = useCallback(() => {
    clearSessionOverride(undefined, sessionId)
    setPreferences(loadPreferences(undefined, sessionId))
    setSessionScoped(false)
  }, [sessionId])

  // Esc：只在本会话有可忽略的建议、且输入框聚焦时接管一次按键；其余情况放行宿主的既有行为。
  useEffect(() => {
    if (!pending) return undefined
    if (!preferences.escDismiss) return undefined

    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return
      if (event.isComposing) return // 输入法组合中优先取消组合
      const active = document.activeElement
      const inComposer = active
        && (active.isContentEditable === true
          || (typeof active.closest === 'function' && active.closest('[contenteditable="true"]') !== null))
      if (!inComposer) return

      // 仅当草稿仍是插件自动填入的文本时才清空；用户改过的内容一律保留。
      if (pending.filled && filledRef.current && draftRef.current === filledRef.current.text) {
        if (inputActions && typeof inputActions.setDraft === 'function') {
          try {
            inputActions.setDraft('')
          } catch {
            // 静默
          }
        }
      }
      if (polishAbortRef.current) {
        polishAbortRef.current.abort()
        polishAbortRef.current = null
      }
      dismissedSeqRef.current = pending.seq
      filledRef.current = null
      setPending(null)
      event.preventDefault()
      event.stopPropagation()
      if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation()
    }

    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [pending, preferences.escDismiss, inputActions])

  // 手动触发：点击工具栏图标时，强制从最近一条回答里提取一次建议。
  // 基线取当前信号版本，避免组件重新挂载（刷新/切换会话/HMR）时重放上一次点击。
  const lastManualRef = useRef(manualTrigger)
  useEffect(() => {
    if (manualTrigger === lastManualRef.current) return undefined
    lastManualRef.current = manualTrigger

    const node = lastAssistant
    if (!node) {
      setPending({
        seq: -1,
        turn: 0,
        text: '',
        summary: '',
        notice: '还没有可用的回答，先发一条消息试试',
        filled: false,
      })
      return undefined
    }

    let result = null
    try {
      result = extractSuggestion(assistantText(node), {
        keywords: preferences.keywords,
        maxLength: preferences.maxLength,
        patterns: preferences.patterns,
      })
    } catch {
      result = null
    }

    // 把建议写入（可选先润色）。
    const fillOrPolish = (entry, suggestionText) => {
      if (!preferences.polish) {
        fillEntry(entry, suggestionText, {})
        return
      }
      const controller = new AbortController()
      polishAbortRef.current = controller
      setPending({ ...entry, summary: suggestionSummary(suggestionText), phase: 'polishing' })
      requestPolish(suggestionText, sessionId, controller.signal, preferences.model)
        .then((polished) => {
          if (controller.signal.aborted) return
          polishAbortRef.current = null
          fillEntry(entry, polished, { polished: true, polishFailed: false })
        })
        .catch(() => {
          if (controller.signal.aborted) return
          polishAbortRef.current = null
          fillEntry(entry, suggestionText, { polished: false, polishFailed: true })
        })
    }

    if (!result) {
      // 008：关键字无结果时，手动触发用大模型提炼最后一段。
      const paragraph = lastParagraph(assistantText(node))
      if (preferences.llmExtract === false || !paragraph) {
        setPending({
          seq: node.seq,
          turn: node.turn,
          text: '',
          summary: '',
          notice: '最近一条回答里没有找到「下一步」建议',
          filled: false,
        })
        return undefined
      }
      const extractController = new AbortController()
      polishAbortRef.current = extractController
      setPending({
        seq: node.seq,
        turn: node.turn,
        text: '',
        summary: '',
        phase: 'extracting',
        filled: false,
      })
      requestExtract(paragraph, sessionId, extractController.signal, preferences.model)
        .then((suggestion) => {
          if (extractController.signal.aborted) return
          polishAbortRef.current = null
          if (!suggestion) {
            setPending({
              seq: node.seq,
              turn: node.turn,
              text: '',
              summary: '',
              notice: '最近一条回答里没有找到「下一步」建议',
              filled: false,
            })
            return
          }
          handledSeqRef.current = Math.max(handledSeqRef.current, node.seq)
          fillOrPolish({ seq: node.seq, turn: node.turn, text: suggestion }, suggestion)
        })
        .catch(() => {
          if (extractController.signal.aborted) return
          polishAbortRef.current = null
          setPending({
            seq: node.seq,
            turn: node.turn,
            text: '',
            summary: '',
            notice: '最近一条回答里没有找到「下一步」建议',
            filled: false,
          })
        })
      return undefined
    }

    handledSeqRef.current = Math.max(handledSeqRef.current, node.seq)
    const entry = { seq: node.seq, turn: node.turn, text: result.text }

    if (preferences.judge === false) {
      fillOrPolish(entry, result.text)
      return undefined
    }
    const judgeController = new AbortController()
    polishAbortRef.current = judgeController
    setPending({ ...entry, summary: suggestionSummary(result.text), phase: 'judging' })
    requestJudge(result.text, sessionId, judgeController.signal, preferences.model)
      .then((actionable) => {
        if (judgeController.signal.aborted) return
        polishAbortRef.current = null
        if (actionable === false) {
          setPending(null)
          return
        }
        fillOrPolish(entry, result.text)
      })
      .catch(() => {
        if (judgeController.signal.aborted) return
        polishAbortRef.current = null
        fillOrPolish(entry, result.text)
      })
    return undefined
  }, [manualTrigger, lastAssistant, preferences, sessionId, fillEntry])

  const toggleSettings = useCallback(() => {
    settingsStore.set(!settingsStore.get())
  }, [])

  const settingsOpen = useSettingsOpen()

  if (!pending && !settingsOpen) return null

  const judging = pending ? pending.phase === 'judging' : false
  const polishing = pending ? pending.phase === 'polishing' : false
  const extracting = pending ? pending.phase === 'extracting' : false
  const badge = pending
    ? (judging || polishing || extracting ? '⏳' : pending.notice ? '·' : pending.filled ? '✓' : '💡')
    : ''
  let headline = ''
  if (pending) {
    if (pending.notice) headline = pending.notice
    else if (judging) headline = '正在判断下一步建议…'
    else if (extracting) headline = '正在提炼最后一段…'
    else if (polishing) headline = '正在润色下一步建议…'
    else if (pending.polishFailed) headline = '建议已填入（润色未完成，已使用原文） · '
    else if (pending.polished) headline = '已润色的建议已填入 · '
    else if (pending.filled) headline = '下一步建议已填入 · '
    else headline = '发现一条下一步建议 · '
  }

  return h(
    'div',
    { className: 'dss-dock', role: 'status', 'aria-live': 'polite' },
    pending
      && h(
        'div',
        { className: 'dss-bar' },
        h('span', { className: 'dss-badge', 'aria-hidden': true }, badge),
        h(
          'span',
          { className: 'dss-text' },
          headline,
          pending.summary
            && h('span', { className: 'dss-summary', title: pending.summary }, pending.summary),
        ),
        h(
          'div',
          { className: 'dss-actions' },
          !pending.filled
            && !polishing
            && !judging
            && !extracting
            && !pending.notice
            && h('button', { type: 'button', className: 'dss-btn dss-btn-primary', onClick: handleFill }, '填入'),
          h('button', { type: 'button', className: 'dss-btn', onClick: handleIgnore }, polishing ? '取消' : '忽略'),
          h(
            'button',
            {
              type: 'button',
              className: 'dss-btn dss-btn-ghost',
              onClick: toggleSettings,
              'aria-expanded': settingsOpen,
            },
            '设置',
          ),
        ),
      ),
    settingsOpen
      && h(SettingsPanel, {
        preferences,
        sessionScoped,
        canScopeSession: Boolean(sessionId),
        onSave: handleSaveSettings,
        onClearOverride: handleClearOverride,
        onClose: () => settingsStore.set(false),
      }),
  )
}

/** 外层守卫：标准 Props 缺失时直接不渲染（不在条件分支里调用 Hook）。 */
function NextStepDock(props) {
  if (typeof props.useConversation !== 'function' || typeof props.useInput !== 'function') return null
  return h(DockInner, props)
}

/** 客户端插件入口。 */
function apply(ctx) {
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => installStyles(), 'next-step: styles')
  }
  ctx.slots.inject('conversation.input.dock', () => ctx.slots.register(
    { name: 'conversation.input.dock', id: 'next-step-suggest', order: 20 },
    NextStepDock,
  ))
  ctx.slots.inject('conversation.input.right', () => ctx.slots.register(
    { name: 'conversation.input.right', id: 'next-step-trigger', order: 5 },
    TriggerButton,
  ))
}
