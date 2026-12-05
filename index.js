/**
 * Host 半：注册 POST /next-step/polish 路由，用当前会话模型把建议润色成可发送的指令。
 * 浏览器半通过同源 fetch 调用；失败时客户端回退原始建议。
 */
import {
  POLISH_SYSTEM_PROMPT,
  framePolishInput,
  normalizePolishedText,
} from './src/core.mjs'

const POLISH_PATH = '/next-step/polish'
const MAX_BODY_BYTES = 16 * 1024
const TIMEOUT_MS = 15_000
const MAX_TOKENS = 256
const TEMPERATURE = 0.2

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
async function streamPolishedText(llm, route, text, signal) {
  const messages = [{ role: 'user', content: [{ type: 'text', text: framePolishInput(text) }] }]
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
    system: POLISH_SYSTEM_PROMPT,
    messages,
    temperature: TEMPERATURE,
    maxTokens: MAX_TOKENS,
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
  return normalizePolishedText(collected)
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

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  const onClose = () => {
    if (!response.writableEnded) controller.abort()
  }
  response.on('close', onClose)

  try {
    const polished = await streamPolishedText(llm, route, text, controller.signal)
    if (!polished) {
      sendJson(response, 422, { ok: false, message: '润色结果为空' })
      return
    }
    sendJson(response, 200, { ok: true, text: polished, provider: route.provider, model: route.model })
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

export function apply(ctx) {
  ctx.inject(['webServer'], (routeCtx) => {
    const webserver = routeCtx.get('webServer')
    if (!webserver || typeof webserver.register !== 'function') return
    routeCtx.effect(() => {
      const dispose = webserver.register({
        kind: 'exact',
        path: POLISH_PATH,
        handler: (request, response) => {
          void handleRequest(ctx, request, response)
        },
      })
      return () => {
        try {
          if (typeof dispose === 'function') dispose()
        } catch {
          // 已随服务销毁
        }
      }
    }, 'next-step: polish route')
  })
}
