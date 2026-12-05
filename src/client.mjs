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
`

/** 插入一次样式表（组件卸载时由 React 移除 style 元素）。 */
function StyleTag() {
  return h('style', { 'data-dss-next-step': STYLE_ID, dangerouslySetInnerHTML: { __html: CSS } })
}

/** 请求宿主润色一条建议；失败时抛出可读错误。 */
async function requestPolish(text, sessionId, signal) {
  const response = await fetch('/next-step/polish', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text, sessionId }),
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

/** 设置面板：开关、模式、关键词、长度上限。 */
function SettingsPanel(props) {
  const { preferences, sessionScoped, canScopeSession, onSave, onClearOverride, onClose } = props
  const [enabled, setEnabled] = useState(preferences.enabled)
  const [mode, setMode] = useState(preferences.mode)
  const [keywords, setKeywords] = useState(preferences.keywords.join('，'))
  const [maxLength, setMaxLength] = useState(String(preferences.maxLength))
  const [escDismiss, setEscDismiss] = useState(preferences.escDismiss)
  const [polish, setPolish] = useState(preferences.polish)
  const [patterns, setPatterns] = useState(preferences.patterns.join('，'))
  const [onlySession, setOnlySession] = useState(sessionScoped)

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
      patterns: patternList,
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
  const [settingsOpen, setSettingsOpen] = useState(false)

  const nodes = chat && chat.legacy ? chat.legacy.nodes : undefined
  const timeline = chat ? chat.timeline : undefined

  const lastAssistant = useMemo(() => findLastAssistant(nodes), [nodes])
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

    // 未开启润色：保持原有行为，零模型调用。
    if (!preferences.polish) {
      fillEntry(entry, result.text, {})
      return
    }

    // 开启润色：先请宿主模型改写，成功填改写结果，失败回退原文。
    const controller = new AbortController()
    polishAbortRef.current = controller
    setPending({ ...entry, summary: suggestionSummary(result.text), phase: 'polishing' })
    requestPolish(result.text, sessionId, controller.signal)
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
    setSettingsOpen(false)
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

  const toggleSettings = useCallback(() => {
    setSettingsOpen((value) => !value)
  }, [])

  if (!pending) return null

  const polishing = pending.phase === 'polishing'
  const badge = polishing ? '⏳' : pending.filled ? '✓' : '💡'
  const headline = polishing
    ? '正在润色下一步建议…'
    : pending.polishFailed
      ? '建议已填入（润色未完成，已使用原文） · '
      : pending.polished
        ? '已润色的建议已填入 · '
        : pending.filled
          ? '下一步建议已填入 · '
          : '发现一条下一步建议 · '

  return h(
    'div',
    { className: 'dss-dock', role: 'status', 'aria-live': 'polite' },
    h(StyleTag, null),
    h(
      'div',
      { className: 'dss-bar' },
      h('span', { className: 'dss-badge', 'aria-hidden': true }, badge),
      h(
        'span',
        { className: 'dss-text' },
        headline,
        h('span', { className: 'dss-summary', title: pending.summary }, pending.summary),
      ),
      h(
        'div',
        { className: 'dss-actions' },
        !pending.filled
          && !polishing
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
        onClose: () => setSettingsOpen(false),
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
  ctx.slots.inject('conversation.input.dock', () => ctx.slots.register(
    { name: 'conversation.input.dock', id: 'next-step-suggest', order: 20 },
    NextStepDock,
  ))
}
