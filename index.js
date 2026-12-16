/**
 * Host 半：注册 POST /next-step/polish 路由，用当前会话模型把建议润色成可发送的指令。
 * 浏览器半通过同源 fetch 调用；失败时客户端回退原始建议。
 */
import {
  POLISH_SYSTEM_PROMPT,
  JUDGE_SYSTEM_PROMPT,
  EXTRACT_SYSTEM_PROMPT,
  buildOpenAIRequestBody,
  frameJudgeInput,
  framePolishInput,
  frameExtractInput,
  isCustomModelReady,
  normalizeBaseURL,
  normalizePolishedText,
  normalizePolishModel,
  parseJudgeVerdict,
  parseExtractedSuggestion,
  shouldDisableThinking,
} from './src/core.mjs'

const POLISH_PATH = '/next-step/polish'
const TEST_PATH = '/next-step/test-model'
const JUDGE_PATH = '/next-step/judge'
const EXTRACT_PATH = '/next-step/extract'
const MAX_BODY_BYTES = 16 * 1024
const TIMEOUT_MS = 15_000
const TEST_TIMEOUT_MS = 10_000
const JUDGE_TIMEOUT_MS = 8_000
const EXTRACT_TIMEOUT_MS = 8_000
const MAX_TOKENS = 256
const TEMPERATURE = 0.2

/** HTTP 状态码到可读错误的映射（不含敏感信息）。 */
function errorMessageForStatus(status) {
  switch (status) {
    case 401:
      return '认证失败（401），请检查 API Key'
    case 403:
      return '无权限（403），请检查 Key 的访问范围'
    case 404:
      return '接口或模型不存在（404），请检查 Base URL 与模型名'
    case 429:
      return '请求过于频繁（429），请稍后再试'
    default:
      return `服务端错误（${status}）`
  }
}

/** 直接调用 OpenAI 兼容接口（自定义模型模式）。 */
export async function callCustomModel(config, text, signal, options = {}) {
  const url = normalizeBaseURL(config.baseURL)
  if (!url) throw new Error('Base URL 无效，请填写 http(s) 地址')
  const system = options.system || POLISH_SYSTEM_PROMPT
  const userText = options.frame ? options.frame(text) : framePolishInput(text)
  const payload = {
    model: config.model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: userText },
    ],
    temperature: TEMPERATURE,
    max_tokens: options.maxTokens || MAX_TOKENS,
  }
  if (shouldDisableThinking(url, config.model)) payload.enable_thinking = false
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify(payload),
    signal,
  })
  if (!response.ok) throw new Error(errorMessageForStatus(response.status))
  const data = await response.json().catch(() => null)
  const content = data && data.choices && data.choices[0] && data.choices[0].message
    ? data.choices[0].message.content
    : ''
  return typeof content === 'string' ? content : ''
}

/** 只依赖模型服务；webServer 通过 ctx.inject 懒挂载（纯 CLI 组合下自动缺席）。 */
export const inject = ['llm']

/** 只接受本机回环请求。 */
function isLoopback(request) {
  const address = request.socket && request.socket.remoteAddress
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1'
}

function sendJson(response, status, payload) {
  if (response.writableEnded) return
  response.statusCode = status
  response.setHeader('content-type', 'application/json; charset=utf-8')
  response.setHeader('cache-control', 'no-store')
  response.end(JSON.stringify(payload))
}

function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    request.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('body too large'))
        request.destroy()
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        reject(new Error('invalid json'))
      }
    })
    request.on('error', reject)
  })
}

function routeOf(value) {
  if (!value || typeof value !== 'object') return undefined
  const provider = typeof value.provider === 'string' ? value.provider.trim() : ''
  const model = typeof value.model === 'string' ? value.model.trim() : ''
  return provider !== '' && model !== '' ? { provider, model } : undefined
}

/** 会话最近一次请求使用的 provider/model。 */
function sessionRouteOf(ctx, sessionId) {
  if (!sessionId) return undefined
  try {
    const sessions = ctx.get('sessions')
    if (!sessions || typeof sessions.get !== 'function') return undefined
    const session = sessions.get(sessionId)
    if (!session) return undefined
    const header = session.requestHeader
    const epoch = typeof header === 'function' ? header.call(session) : header
    return routeOf(epoch && epoch.config)
  } catch {
    return undefined
  }
}

/** 宿主默认模型选择。 */
function defaultRouteOf(ctx) {
  try {
    const service = ctx.get('agentDefaultModel')
    if (!service || typeof service.currentSelection !== 'function') return undefined
    return routeOf(service.currentSelection())
  } catch {
    return undefined
  }
}

/** 调模型并把流式结果收敛成最终文本。 */
async function streamPolishedText(llm, route, text, signal, options = {}) {
  const system = options.system || POLISH_SYSTEM_PROMPT
  const userText = options.frame ? options.frame(text) : framePolishInput(text)
  const messages = [{ role: 'user', content: [{ type: 'text', text: userText }] }]
  let assembler = null
  try {
    const module = await import('@deepseek-ai/dsh-llm')
    if (module && typeof module.BlockAssembler === 'function') assembler = new module.BlockAssembler()
  } catch {
    // 退化到手动聚合 text-delta
  }

  let collected = ''
  for await (const chunk of llm.stream({
    provider: route.provider,
    model: route.model,
    system,
    messages,
    temperature: TEMPERATURE,
    maxTokens: options.maxTokens || MAX_TOKENS,
    signal,
  })) {
    if (assembler) {
      assembler.push(chunk)
      continue
    }
    if (chunk && chunk.type === 'text-delta' && typeof chunk.text === 'string') collected += chunk.text
  }

  if (assembler) {
    const finish = assembler.finish
    if (finish && finish.kind !== 'stop') {
      const reason = finish.failure && finish.failure.message ? finish.failure.message : finish.kind
      throw new Error(`模型调用未正常结束：${reason}`)
    }
    collected = assembler
      .blocks()
      .filter((block) => block && block.type === 'text')
      .map((block) => block.text)
      .join('\n')
  }
  return options.raw ? collected : normalizePolishedText(collected)
}

async function handleRequest(ctx, request, response) {
  if (!isLoopback(request)) {
    sendJson(response, 403, { ok: false, message: 'forbidden' })
    return
  }
  if (request.method !== 'POST') {
    sendJson(response, 405, { ok: false, message: 'only POST' })
    return
  }

  let body
  try {
    body = await readJsonBody(request)
  } catch (error) {
    sendJson(response, 422, {
      ok: false,
      message: error.message === 'body too large' ? '请求体过大' : '请求体不是有效 JSON',
    })
    return
  }

  const record = body && typeof body === 'object' ? body : {}
  const text = typeof record.text === 'string' ? record.text.trim() : ''
  if (text === '') {
    sendJson(response, 422, { ok: false, message: '缺少待润色文本' })
    return
  }

  const sessionId = typeof record.sessionId === 'string' ? record.sessionId : undefined
  const modelConfig = normalizePolishModel(record.model)
  const customReady = isCustomModelReady(modelConfig)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  const onClose = () => {
    if (!response.writableEnded) controller.abort()
  }
  response.on('close', onClose)

  try {
    let polished = ''
    let provider = 'custom'
    let modelName = modelConfig.model

    if (customReady) {
      polished = await callCustomModel(modelConfig, text, controller.signal)
    } else {
      const route = sessionRouteOf(ctx, sessionId) || defaultRouteOf(ctx)
      if (!route) {
        sendJson(response, 503, { ok: false, message: '未配置可用模型' })
        return
      }
      const llm = ctx.get('llm')
      if (!llm || typeof llm.stream !== 'function') {
        sendJson(response, 503, { ok: false, message: 'LLM 服务不可用' })
        return
      }
      polished = await streamPolishedText(llm, route, text, controller.signal)
      provider = route.provider
      modelName = route.model
    }

    if (!polished) {
      sendJson(response, 422, { ok: false, message: '润色结果为空' })
      return
    }
    sendJson(response, 200, { ok: true, text: polished, provider, model: modelName })
  } catch (error) {
    const aborted = controller.signal.aborted
    sendJson(response, aborted ? 504 : 502, {
      ok: false,
      message: aborted ? '润色超时' : `润色失败：${error && error.message ? error.message : String(error)}`,
    })
  } finally {
    clearTimeout(timer)
    response.removeListener('close', onClose)
  }
}

/** 连接测试：用极短请求验证 Base URL / Key / 模型是否可用。 */
async function handleTestModel(request, response) {
  if (!isLoopback(request)) {
    sendJson(response, 403, { ok: false, error: 'forbidden' })
    return
  }
  if (request.method !== 'POST') {
    sendJson(response, 405, { ok: false, error: 'only POST' })
    return
  }

  let body
  try {
    body = await readJsonBody(request)
  } catch {
    sendJson(response, 422, { ok: false, error: '请求体不是有效 JSON' })
    return
  }

  const record = body && typeof body === 'object' ? body : {}
  const config = normalizePolishModel(record.model)
  if (!isCustomModelReady(config)) {
    sendJson(response, 200, { ok: false, elapsedMs: 0, model: config.model, error: '请先填写 Base URL、API Key 与模型名' })
    return
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TEST_TIMEOUT_MS)
  const started = Date.now()
  try {
    await callCustomModel(config, 'ping', controller.signal)
    sendJson(response, 200, { ok: true, elapsedMs: Date.now() - started, model: config.model, error: null })
  } catch (error) {
    const aborted = controller.signal.aborted
    const message = aborted
      ? '连接超时（10 秒）'
      : (error && error.message ? error.message : String(error))
    sendJson(response, 200, { ok: false, elapsedMs: Date.now() - started, model: config.model, error: message })
  } finally {
    clearTimeout(timer)
  }
}

/** 可执行性判断：调用模型判断候选是否为可执行的下一步行动指令。 */
async function handleJudge(ctx, request, response) {
  if (!isLoopback(request)) {
    sendJson(response, 403, { ok: false, message: 'forbidden' })
    return
  }
  if (request.method !== 'POST') {
    sendJson(response, 405, { ok: false, message: 'only POST' })
    return
  }

  let body
  try {
    body = await readJsonBody(request)
  } catch {
    sendJson(response, 422, { ok: false, message: '请求体不是有效 JSON' })
    return
  }

  const record = body && typeof body === 'object' ? body : {}
  const text = typeof record.text === 'string' ? record.text.trim() : ''
  if (text === '') {
    sendJson(response, 422, { ok: false, message: '缺少待判断文本' })
    return
  }

  const sessionId = typeof record.sessionId === 'string' ? record.sessionId : undefined
  const modelConfig = normalizePolishModel(record.model)
  const customReady = isCustomModelReady(modelConfig)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), JUDGE_TIMEOUT_MS)
  const options = { system: JUDGE_SYSTEM_PROMPT, frame: frameJudgeInput, raw: true, maxTokens: 64 }

  try {
    let rawText = ''
    if (customReady) {
      rawText = await callCustomModel(modelConfig, text, controller.signal, options)
    } else {
      const route = sessionRouteOf(ctx, sessionId) || defaultRouteOf(ctx)
      if (!route) {
        sendJson(response, 503, { ok: false, message: '未配置可用模型' })
        return
      }
      const llm = ctx.get('llm')
      if (!llm || typeof llm.stream !== 'function') {
        sendJson(response, 503, { ok: false, message: 'LLM 服务不可用' })
        return
      }
      rawText = await streamPolishedText(llm, route, text, controller.signal, options)
    }

    const actionable = parseJudgeVerdict(rawText)
    if (actionable === null) {
      sendJson(response, 200, { ok: false, message: '判断结果无法解析' })
      return
    }
    sendJson(response, 200, { ok: true, actionable })
  } catch (error) {
    const aborted = controller.signal.aborted
    sendJson(response, 200, {
      ok: false,
      message: aborted ? '判断超时' : `判断失败：${error && error.message ? error.message : String(error)}`,
    })
  } finally {
    clearTimeout(timer)
  }
}

/** 手动触发的 LLM 提炼兜底：从最后一段里提炼下一步行动建议。 */
async function handleExtract(ctx, request, response) {
  if (!isLoopback(request)) {
    sendJson(response, 403, { ok: false, message: 'forbidden' })
    return
  }
  if (request.method !== 'POST') {
    sendJson(response, 405, { ok: false, message: 'only POST' })
    return
  }

  let body
  try {
    body = await readJsonBody(request)
  } catch {
    sendJson(response, 422, { ok: false, message: '请求体不是有效 JSON' })
    return
  }

  const record = body && typeof body === 'object' ? body : {}
  const text = typeof record.text === 'string' ? record.text.trim() : ''
  if (text === '') {
    sendJson(response, 422, { ok: false, message: '缺少待提炼文本' })
    return
  }

  const sessionId = typeof record.sessionId === 'string' ? record.sessionId : undefined
  const modelConfig = normalizePolishModel(record.model)
  const customReady = isCustomModelReady(modelConfig)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), EXTRACT_TIMEOUT_MS)
  const options = { system: EXTRACT_SYSTEM_PROMPT, frame: frameExtractInput, raw: true }

  try {
    let rawText = ''
    if (customReady) {
      rawText = await callCustomModel(modelConfig, text, controller.signal, options)
    } else {
      const route = sessionRouteOf(ctx, sessionId) || defaultRouteOf(ctx)
      if (!route) {
        sendJson(response, 503, { ok: false, message: '未配置可用模型' })
        return
      }
      const llm = ctx.get('llm')
      if (!llm || typeof llm.stream !== 'function') {
        sendJson(response, 503, { ok: false, message: 'LLM 服务不可用' })
        return
      }
      rawText = await streamPolishedText(llm, route, text, controller.signal, options)
    }

    const suggestion = parseExtractedSuggestion(rawText)
    sendJson(response, 200, { ok: true, suggestion })
  } catch (error) {
    const aborted = controller.signal.aborted
    sendJson(response, 200, {
      ok: false,
      message: aborted ? '提炼超时' : `提炼失败：${error && error.message ? error.message : String(error)}`,
    })
  } finally {
    clearTimeout(timer)
  }
}

export function apply(ctx) {
  ctx.inject(['webServer'], (routeCtx) => {
    const webserver = routeCtx.get('webServer')
    if (!webserver || typeof webserver.register !== 'function') return
    routeCtx.effect(() => {
      const disposePolish = webserver.register({
        kind: 'exact',
        path: POLISH_PATH,
        handler: (request, response) => {
          void handleRequest(ctx, request, response)
        },
      })
      const disposeTest = webserver.register({
        kind: 'exact',
        path: TEST_PATH,
        handler: (request, response) => {
          void handleTestModel(request, response)
        },
      })
      const disposeJudge = webserver.register({
        kind: 'exact',
        path: JUDGE_PATH,
        handler: (request, response) => {
          void handleJudge(ctx, request, response)
        },
      })
      const disposeExtract = webserver.register({
        kind: 'exact',
        path: EXTRACT_PATH,
        handler: (request, response) => {
          void handleExtract(ctx, request, response)
        },
      })
      return () => {
        for (const dispose of [disposePolish, disposeTest, disposeJudge, disposeExtract]) {
          try {
            if (typeof dispose === 'function') dispose()
          } catch {
            // 已随服务销毁
          }
        }
      }
    }, 'next-step: polish routes')
  })
}
