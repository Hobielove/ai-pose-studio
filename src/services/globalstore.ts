import type { ApiConfig, GlobalStoreParams, ProviderEndpointConfig, RecipeState } from '@/types/gallery'
import { GLOBALSTORE_BASE_URL, globalStoreBaseUrl, globalStoreTaskEndpoint } from '@/lib/globalstoreUrl'
import { poseImagePath } from '@/lib/recipeImages'
import { toPublicHttpsUrl } from '@/lib/publicUrl'
import { t } from '@/i18n'
import type { GenerationProgress } from './aiGenerator'

export { GLOBALSTORE_BASE_URL, globalStoreBaseUrl, globalStoreTaskEndpoint }
export const GLOBALSTORE_MODEL = 'seedream_5.0Pro'
export const GLOBALSTORE_ORIGIN = 'https://saas.globalstore.ai'
const POLL_INTERVAL_MS = 6000
const POLL_DEADLINE_MS = 600000
const RESULT_DOWNLOAD_PATH = '/api/globalstore/result'
const DOWNLOAD_ATTEMPTS = 3

export const GLOBALSTORE_ASPECT_RATIOS = ['1:1', '3:4', '4:3', '16:9', '9:16', '3:2', '2:3', '21:9'] as const
export const GLOBALSTORE_RESOLUTIONS = ['1K', '2K'] as const
export const DEFAULT_GLOBALSTORE_PARAMS: GlobalStoreParams = { aspectRatio: '1:1', resolution: '1K' }
export const GLOBALSTORE_LOCAL_REFERENCE_ERROR = '[GlobalStore] Reference images must be publicly reachable HTTPS URLs. A local upload, data URL, or non-HTTPS address cannot be submitted.'

export interface GlobalStoreTaskHandle {
  provider: 'globalstore'
  taskId: string
  baseUrl: string
  model: string
  submittedAt: number
  useProxy: boolean
}
export interface PreparedGlobalStoreGeneration {
  provider: 'globalstore'
  baseUrl: string
  payload: ReturnType<typeof globalStorePayload>
}
export class GlobalStoreRejectedError extends Error {}
export class GlobalStoreTerminalError extends Error {}
export class GlobalStoreUnknownError extends Error {
  constructor() {
    super('[GlobalStore] 提交结果未知：任务可能已创建并开始计费。请在 GlobalStore 核对任务，勿重复提交。')
  }
}
class GlobalStoreHttpError extends Error {
  status: number
  retryAfter: number
  constructor(status: number, message: string, retryAfter: number) {
    super(`[GlobalStore] HTTP ${status}：${message}`)
    this.status = status
    this.retryAfter = retryAfter
  }
}

export function resolveGlobalStoreModel(provider: Pick<ProviderEndpointConfig, 'model' | 'customModel'>): string {
  const model = (provider.model === 'custom' ? provider.customModel : provider.model).trim()
  if (!model) throw new Error('请选择或填写有效的模型名称')
  return model
}

export function isGlobalStoreAspectRatio(value: unknown): value is GlobalStoreParams['aspectRatio'] {
  return GLOBALSTORE_ASPECT_RATIOS.includes(value as GlobalStoreParams['aspectRatio'])
}
export function isGlobalStoreResolution(value: unknown): value is GlobalStoreParams['resolution'] {
  return GLOBALSTORE_RESOLUTIONS.includes(value as GlobalStoreParams['resolution'])
}

/** Gallery-relative paths become public HTTPS URLs. Local uploads and data URLs fail before any request. */
export function resolveGlobalStoreReference(src: string): string {
  const trimmed = src.trim()
  if (!trimmed || /^(data:|blob:)/i.test(trimmed)) throw new Error(GLOBALSTORE_LOCAL_REFERENCE_ERROR)
  const mapped = toPublicHttpsUrl(trimmed)
  if (!mapped || /^(data:|blob:)/i.test(mapped)) throw new Error(GLOBALSTORE_LOCAL_REFERENCE_ERROR)
  let url: URL
  try {
    url = new URL(mapped)
  } catch {
    throw new Error(GLOBALSTORE_LOCAL_REFERENCE_ERROR)
  }
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error(GLOBALSTORE_LOCAL_REFERENCE_ERROR)
  return url.toString()
}

export function globalStoreReferenceUrls(recipe: RecipeState): string[] {
  const raw = [
    recipe.portrait && (recipe.portrait.原图 || recipe.portrait.缩略图),
    recipe.costume && (recipe.costume.预览图 || recipe.costume.原图 || recipe.costume.缩略图),
    recipe.pose && poseImagePath(recipe.pose),
    ...(recipe.extraImages || []).map((image) => image.url),
  ].filter((src): src is string => Boolean(src))
  const urls = raw.map(resolveGlobalStoreReference)
  if (urls.length > 10) throw new Error('[GlobalStore] 参考图最多 10 张，请先移除多余参考图')
  return urls
}

export function globalStorePayload(prompt: string, params: GlobalStoreParams, referenceImages: string[], model: string) {
  if (!prompt.trim()) throw new Error('[GlobalStore] 提示词不能为空')
  if (!isGlobalStoreAspectRatio(params.aspectRatio)) throw new Error('[GlobalStore] 不支持的画幅比例')
  if (!isGlobalStoreResolution(params.resolution)) throw new Error('[GlobalStore] 分辨率仅支持 1K 或 2K')
  if (referenceImages.length > 10) throw new Error('[GlobalStore] 参考图最多 10 张，请先移除多余参考图')
  if (referenceImages.some((url) => !url.startsWith('https://') || url.startsWith('data:'))) throw new Error(GLOBALSTORE_LOCAL_REFERENCE_ERROR)
  if (!model.trim()) throw new Error('请选择或填写有效的模型名称')
  return {
    model,
    prompt,
    reference_images: referenceImages,
    aspect_ratio: params.aspectRatio,
    resolution: params.resolution,
  }
}

function sniffImageMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)) return 'image/png'
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg'
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end))
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp'
  if (['GIF87a', 'GIF89a'].includes(ascii(0, 6))) return 'image/gif'
  return null
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const mime = blob.type.startsWith('image/') ? blob.type.split(';')[0] : sniffImageMime(bytes)
  if (!mime || !bytes.byteLength) throw new Error('[GlobalStore] 下载结果不是有效图片；请恢复任务重试')
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return `data:${mime};base64,${btoa(binary)}`
}

async function request(target: string, apiKey: string, useProxy: boolean, init: RequestInit = {}) {
  if (!apiKey.trim()) throw new Error('[GlobalStore] 请配置 API Key')
  const headers = new Headers(init.headers)
  headers.set('Authorization', `Bearer ${apiKey.trim()}`)
  if (useProxy) headers.set('x-target-url', target)
  const response = await fetch(useProxy ? '/api/proxy' : target, {
    ...init,
    headers,
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.any([...(init.signal ? [init.signal] : []), AbortSignal.timeout(60000)]),
  })
  const text = await response.text()
  let data: Record<string, unknown> = {}
  if (text) {
    try { data = JSON.parse(text) as Record<string, unknown> } catch { data = { message: text.slice(0, 1500) } }
  }
  if (!response.ok) {
    const detail = typeof data.error === 'string'
      ? data.error
      : typeof data.message === 'string'
        ? data.message
        : text.slice(0, 1500)
    const retry = response.headers.get('retry-after')
    const retryAfter = retry ? (Number.isFinite(Number(retry)) ? Number(retry) * 1000 : Date.parse(retry) - Date.now()) : 0
    throw new GlobalStoreHttpError(response.status, detail, Math.max(0, retryAfter || 0))
  }
  return data
}

const delay = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  signal?.throwIfAborted()
  const abort = () => { clearTimeout(timer); reject(signal?.reason) }
  const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve() }, ms)
  signal?.addEventListener('abort', abort, { once: true })
})

class GlobalStoreDownloadKeptError extends Error {}

function downloadInterrupted(taskId: string) {
  return new GlobalStoreDownloadKeptError(t('[GlobalStore] 结果下载中断；任务 {id} 已保留，可恢复重试。结果链接会过期，请尽快恢复。', { id: taskId }))
}

function resultUrl(data: Record<string, unknown>): string | null {
  const candidate = typeof data.result_url === 'string' && data.result_url
    ? data.result_url
    : typeof data.image_url === 'string' && data.image_url
      ? data.image_url
      : ''
  if (!candidate) return null
  try {
    const url = new URL(candidate)
    return url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

export async function resumeGlobalStoreTask(params: {
  task: GlobalStoreTaskHandle
  apiKey: string
  signal?: AbortSignal
  onProgress?: (progress: GenerationProgress) => void
}) {
  const { task, apiKey, signal, onProgress } = params
  globalStoreBaseUrl(task.baseUrl)
  const deadline = Date.now() + POLL_DEADLINE_MS
  let backoff = POLL_INTERVAL_MS
  while (Date.now() < deadline) {
    signal?.throwIfAborted()
    let data: Record<string, unknown>
    try {
      data = await request(globalStoreTaskEndpoint(task.baseUrl, task.taskId), apiKey, task.useProxy, { signal })
      backoff = POLL_INTERVAL_MS
    } catch (error) {
      signal?.throwIfAborted()
      if (error instanceof GlobalStoreHttpError && error.status !== 429 && error.status < 500 && !(error.status === 404 && Date.now() - task.submittedAt < 60000)) throw error
      onProgress?.({ stage: 'queue', message: 'GlobalStore 查询中断，正在退避重试；任务记录已保留' })
      await delay(Math.min(Math.max(backoff, error instanceof GlobalStoreHttpError ? error.retryAfter : 0), Math.max(0, deadline - Date.now())), signal)
      backoff = Math.min(backoff * 2, 30000)
      continue
    }
    const status = typeof data.status === 'string' ? data.status.toLowerCase() : ''
    if (status === 'failed') {
      const detail = typeof data.error === 'string' ? data.error : JSON.stringify(data.error ?? data).slice(0, 1000)
      throw new GlobalStoreTerminalError(`[GlobalStore] 任务 ${task.taskId} failed：${detail}`)
    }
    if (status === 'completed') {
      onProgress?.({ stage: 'download', message: 'GlobalStore 生成完成，正在下载并保存图片…' })
      const url = resultUrl(data)
      if (!url) throw new Error(`[GlobalStore] 任务 ${task.taskId} 已完成但没有可下载的 HTTPS 结果地址，任务已保留`)
      const imageUrl = await downloadCompletedImage(task, apiKey, url, signal)
      return { imageUrl, modelUsed: task.model, providerUsed: 'globalstore' as const }
    }
    if (status !== 'queued' && status !== 'processing') {
      throw new Error(`[GlobalStore] 未知任务状态 ${String(data.status)}，任务 ${task.taskId} 已保留`)
    }
    onProgress?.({
      stage: status === 'queued' ? 'queue' : 'running',
      message: status === 'queued' ? 'GlobalStore 排队中…' : 'GlobalStore 生成中…',
      ...(typeof data.progress === 'number' ? { percent: Math.max(0, Math.min(100, data.progress)) } : {}),
    })
    await delay(POLL_INTERVAL_MS, signal)
  }
  throw new Error(`[GlobalStore] 查询超时；任务 ${task.taskId} 已保留，可稍后恢复`)
}

const retryableDownloadStatus = (status: number) => status === 408 || status === 429 || status >= 500

/** Same-origin download avoids CDN CORS. A missing route falls back to a direct fetch. */
async function downloadCompletedImage(task: GlobalStoreTaskHandle, apiKey: string, resultHttpsUrl: string, signal?: AbortSignal) {
  let lastError: unknown
  for (let attempt = 0; attempt < DOWNLOAD_ATTEMPTS; attempt++) {
    signal?.throwIfAborted()
    try {
      const sameOrigin = task.useProxy
        ? await fetch(`${RESULT_DOWNLOAD_PATH}?${new URLSearchParams({ taskId: task.taskId, base: task.baseUrl })}`, {
            headers: { Authorization: `Bearer ${apiKey.trim()}` },
            cache: 'no-store',
            signal: AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(90000)]),
          })
        : null
      const htmlFallback = sameOrigin?.ok && (sameOrigin.headers.get('content-type') || '').includes('text/html')
      if (htmlFallback) await sameOrigin?.body?.cancel()
      const response = !sameOrigin || htmlFallback
        ? await fetch(resultHttpsUrl, {
            cache: 'no-store',
            signal: AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(90000)]),
          })
        : sameOrigin
      if (!response.ok) {
        await response.body?.cancel()
        if (retryableDownloadStatus(response.status) && attempt < DOWNLOAD_ATTEMPTS - 1) {
          lastError = new Error(`HTTP ${response.status}`)
          continue
        }
        throw new GlobalStoreDownloadKeptError(t('[GlobalStore] 图片下载失败 HTTP {status}；任务 {id} 已保留，可恢复重试', { status: response.status, id: task.taskId }))
      }
      return await blobToDataUrl(await response.blob())
    } catch (error) {
      signal?.throwIfAborted()
      if (error instanceof GlobalStoreDownloadKeptError) throw error
      lastError = error
    }
  }
  if (lastError instanceof GlobalStoreDownloadKeptError) throw lastError
  throw downloadInterrupted(task.taskId)
}

export async function generateWithGlobalStore(params: {
  recipe: RecipeState
  prompt: string
  config: ApiConfig
  signal?: AbortSignal
  onProgress?: (progress: GenerationProgress) => void
  onSubmitting?: (prepared: PreparedGlobalStoreGeneration) => Promise<void>
  onSubmitted?: (task: GlobalStoreTaskHandle) => Promise<void>
}) {
  const { config, signal, onProgress } = params
  const provider = config.providers.globalstore
  const baseUrl = globalStoreBaseUrl(provider.baseUrl)
  const model = resolveGlobalStoreModel(provider)
  const references = globalStoreReferenceUrls(params.recipe)
  const payload = globalStorePayload(params.prompt, config.globalstoreParams, references, model)
  await params.onSubmitting?.({ provider: 'globalstore', baseUrl, payload })
  signal?.throwIfAborted()
  onProgress?.({ stage: 'queue', message: '正在提交 GlobalStore 任务…' })
  const submittedAt = Date.now()
  let data: Record<string, unknown>
  try {
    // Creating a task is not idempotent: never retry this request.
    data = await request(globalStoreTaskEndpoint(baseUrl), provider.apiKey, config.useProxy, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    })
  } catch (error) {
    if (signal?.aborted) throw error
    if (error instanceof GlobalStoreHttpError && [400, 401, 403, 404, 413, 422].includes(error.status)) throw new GlobalStoreRejectedError(error.message)
    throw new GlobalStoreUnknownError()
  }
  const taskId = typeof data.id === 'string' ? data.id : ''
  if (!taskId) throw new GlobalStoreUnknownError()
  const task: GlobalStoreTaskHandle = { provider: 'globalstore', taskId, baseUrl, model, submittedAt, useProxy: config.useProxy }
  try { await params.onSubmitted?.(task) } catch {
    throw new Error(`[GlobalStore] 任务已创建但记录保存失败。任务编号：${task.taskId}；请保留编号并恢复，勿重复提交。`)
  }
  return resumeGlobalStoreTask({ task, apiKey: provider.apiKey, signal, onProgress })
}
