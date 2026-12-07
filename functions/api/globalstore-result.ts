import { globalStoreBaseUrl, globalStoreTaskEndpoint } from '../../src/lib/globalstoreUrl.ts'
import { isOriginAllowed, type ProxyEnv } from './proxy.ts'

export const GLOBALSTORE_RESULT_PATH = '/api/globalstore/result'
const MAX_RESULT_BYTES = 20 * 1024 * 1024
const MAX_REDIRECTS = 5
const TASK_ID_RE = /^[A-Za-z0-9._:~-]{1,200}$/

const jsonResponse = (status: number, message: string) =>
  new Response(JSON.stringify({ error: { message } }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })

function resultImageUrl(data: Record<string, unknown>): string | null {
  const candidate = typeof data.result_url === 'string' && data.result_url
    ? data.result_url
    : typeof data.image_url === 'string' && data.image_url
      ? data.image_url
      : ''
  if (!candidate) return null
  try {
    const url = new URL(candidate)
    if (url.protocol !== 'https:' || url.username || url.password) return null
    return url.toString()
  } catch {
    return null
  }
}

export function sniffImageMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)) return 'image/png'
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg'
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end))
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp'
  if (['GIF87a', 'GIF89a'].includes(ascii(0, 6))) return 'image/gif'
  return null
}

async function readCapped(response: Response, limit: number): Promise<Uint8Array> {
  const declared = Number(response.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > limit) {
    await response.body?.cancel()
    throw new Error('too-large')
  }
  if (!response.body) return new Uint8Array()
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let received = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    received += value.byteLength
    if (received > limit) {
      await reader.cancel()
      throw new Error('too-large')
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(received)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return bytes
}

/** Follow only credential-free HTTPS redirects. The image host is not given the API key. */
async function fetchHttpsImage(url: string): Promise<Response | { error: string }> {
  let current = new URL(url)
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (current.protocol !== 'https:' || current.username || current.password) {
      return { error: 'Result URL must stay on HTTPS without credentials' }
    }
    const upstream = await fetch(current.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: { Accept: 'image/*,application/octet-stream;q=0.9,*/*;q=0.1' },
    })
    if (upstream.status >= 300 && upstream.status < 400) {
      const location = upstream.headers.get('location')
      await upstream.body?.cancel()
      if (!location) return { error: 'Result URL redirect was missing a Location header' }
      try {
        current = new URL(location, current)
      } catch {
        return { error: 'Result URL redirect was invalid' }
      }
      continue
    }
    return upstream
  }
  return { error: 'Too many redirects while downloading the result image' }
}

/**
 * Re-read the saved GlobalStore task and download its result on the server.
 * The browser never fetches the CDN URL, so a missing CORS header cannot fail the download.
 * Callers cannot supply result_url; the address comes only from the task query.
 */
export async function handleGlobalStoreResult(context: { request: Request; env?: ProxyEnv }) {
  const { request, env } = context
  if (request.method !== 'GET') return jsonResponse(405, 'Method Not Allowed')
  const url = new URL(request.url)
  if (url.searchParams.has('result_url') || url.searchParams.has('image_url') || url.searchParams.has('url')) {
    return jsonResponse(400, 'Result URLs cannot be supplied by the client')
  }
  const taskId = (url.searchParams.get('taskId') || '').trim()
  if (!TASK_ID_RE.test(taskId)) return jsonResponse(400, 'Missing or invalid taskId')
  const authorization = request.headers.get('authorization') || ''
  if (!/^Bearer\s+\S/.test(authorization)) return jsonResponse(401, 'Missing Authorization bearer token')

  let taskUrl: string
  try {
    const base = globalStoreBaseUrl(url.searchParams.get('base') || '')
    if (!isOriginAllowed(new URL(base), env?.PROXY_ALLOWED_ORIGINS)) {
      return jsonResponse(403, 'GlobalStore base origin not allowed')
    }
    taskUrl = globalStoreTaskEndpoint(base, taskId)
  } catch (error) {
    return jsonResponse(400, error instanceof Error ? error.message : 'Invalid GlobalStore base URL')
  }

  let taskResponse: Response
  try {
    taskResponse = await fetch(taskUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: { Authorization: authorization, Accept: 'application/json' },
    })
  } catch (error) {
    return jsonResponse(502, error instanceof Error ? error.message : 'Failed to query GlobalStore task')
  }
  if (taskResponse.status >= 300 && taskResponse.status < 400) {
    await taskResponse.body?.cancel()
    return jsonResponse(502, 'GlobalStore task lookup redirect blocked')
  }
  const taskText = await taskResponse.text()
  let data: Record<string, unknown> = {}
  if (taskText) {
    try { data = JSON.parse(taskText) as Record<string, unknown> } catch { data = {} }
  }
  if (!taskResponse.ok) {
    const detail = typeof data.error === 'string' ? data.error : typeof data.message === 'string' ? data.message : `HTTP ${taskResponse.status}`
    const status = taskResponse.status === 401 || taskResponse.status === 403 ? taskResponse.status : 502
    return jsonResponse(status, `GlobalStore task lookup failed: ${detail}`.slice(0, 1500))
  }
  const status = typeof data.status === 'string' ? data.status.toLowerCase() : ''
  if (status === 'failed') {
    const detail = typeof data.error === 'string' ? data.error : JSON.stringify(data.error ?? '').slice(0, 1000)
    return jsonResponse(409, `GlobalStore task failed: ${detail}`)
  }
  if (status !== 'completed') {
    return jsonResponse(409, `GlobalStore task is not completed (status: ${String(data.status || 'unknown')})`)
  }
  const imageUrl = resultImageUrl(data)
  if (!imageUrl) return jsonResponse(502, 'Task completed but no HTTPS result URL was returned')

  let imageResponse: Response | { error: string }
  try {
    imageResponse = await fetchHttpsImage(imageUrl)
  } catch (error) {
    return jsonResponse(502, error instanceof Error ? error.message : 'Failed to download result image')
  }
  if ('error' in imageResponse) return jsonResponse(502, imageResponse.error)
  if (!imageResponse.ok) {
    await imageResponse.body?.cancel()
    const expired = imageResponse.status === 403 || imageResponse.status === 404 || imageResponse.status === 410
    return jsonResponse(502, expired
      ? `Result link is no longer available (HTTP ${imageResponse.status})`
      : `Result image download failed HTTP ${imageResponse.status}`)
  }
  let bytes: Uint8Array
  try {
    bytes = await readCapped(imageResponse, MAX_RESULT_BYTES)
  } catch (error) {
    if (error instanceof Error && error.message === 'too-large') return jsonResponse(413, `Result image exceeds ${MAX_RESULT_BYTES} bytes`)
    return jsonResponse(502, error instanceof Error ? error.message : 'Failed to read result image')
  }
  const declaredType = (imageResponse.headers.get('content-type') || '').split(';')[0].trim()
  const mime = declaredType.startsWith('image/') ? declaredType : sniffImageMime(bytes)
  if (!mime || !bytes.byteLength) return jsonResponse(502, 'Downloaded result was not a valid image')
  return new Response(bytes, {
    status: 200,
    headers: { 'Content-Type': mime, 'Cache-Control': 'no-store' },
  })
}

export const onRequestGet = handleGlobalStoreResult
