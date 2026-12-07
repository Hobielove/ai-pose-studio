import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_GLOBALSTORE_PARAMS,
  GLOBALSTORE_BASE_URL,
  GLOBALSTORE_LOCAL_REFERENCE_ERROR,
  GLOBALSTORE_MODEL,
  GlobalStoreRejectedError,
  GlobalStoreTerminalError,
  GlobalStoreUnknownError,
  generateWithGlobalStore,
  globalStoreBaseUrl,
  globalStorePayload,
  globalStoreReferenceUrls,
  globalStoreTaskEndpoint,
  resolveGlobalStoreModel,
  resumeGlobalStoreTask,
} from '../src/services/globalstore'
import { handleGlobalStoreResult } from '../functions/api/globalstore-result'
import { handleProxy } from '../functions/api/proxy'
import type { ApiConfig, RecipeState } from '../src/types/gallery'

const nativeFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = nativeFetch })
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0])
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
const recipe = {
  portrait: { 原图: 'img/portrait/face.webp' },
  costume: { 预览图: 'img/costume/look.webp', 原图: 'other' },
  pose: { 原图: 'img/pose/sit.webp' },
  extraImages: [{ id: 'e', name: 'extra', url: 'https://cdn.example.com/extra.png' }],
} as RecipeState
const config = {
  providers: { globalstore: { baseUrl: GLOBALSTORE_BASE_URL, apiKey: 'test-secret', model: GLOBALSTORE_MODEL, customModel: '' } },
  globalstoreParams: DEFAULT_GLOBALSTORE_PARAMS,
  useProxy: true,
} as ApiConfig
const task = { provider: 'globalstore' as const, taskId: 'task-1', model: GLOBALSTORE_MODEL, baseUrl: GLOBALSTORE_BASE_URL, submittedAt: 1, useProxy: true }

test('joins the documented base and tasks path, and keeps a pasted tasks URL from doubling', () => {
  assert.equal(globalStoreTaskEndpoint(GLOBALSTORE_BASE_URL), 'https://saas.globalstore.ai/kyyReactApiServer/v2/model-center/tasks')
  assert.equal(globalStoreTaskEndpoint(`${GLOBALSTORE_BASE_URL}/`), 'https://saas.globalstore.ai/kyyReactApiServer/v2/model-center/tasks')
  assert.equal(globalStoreBaseUrl('https://saas.globalstore.ai/kyyReactApiServer/v2/model-center/tasks'), 'https://saas.globalstore.ai/kyyReactApiServer')
  assert.equal(globalStoreTaskEndpoint('https://mirror.example.com/kyyReactApiServer', 'task/1'), 'https://mirror.example.com/kyyReactApiServer/v2/model-center/tasks/task%2F1')
  assert.throws(() => globalStoreBaseUrl('http://saas.globalstore.ai/kyyReactApiServer'), /HTTPS/)
  assert.throws(() => globalStoreBaseUrl('https://user:pass@saas.globalstore.ai/kyyReactApiServer'), /HTTPS/)
})

test('reference images become public HTTPS URLs and local or data URLs fail before submit', () => {
  const urls = globalStoreReferenceUrls(recipe)
  assert.deepEqual(urls, [
    'https://ai-portrait-gallery.pages.dev/img/face.png',
    'https://ai-costume-gallery.pages.dev/img/costume/look.webp',
    'https://ai-pose-gallery.pages.dev/img/pose/sit.webp',
    'https://cdn.example.com/extra.png',
  ])
  const body = globalStorePayload('a character', DEFAULT_GLOBALSTORE_PARAMS, urls, 'custom-model')
  assert.equal(body.model, 'custom-model')
  assert.equal(body.aspect_ratio, '1:1')
  assert.equal(body.resolution, '1K')
  assert.deepEqual(body.reference_images, urls)
  assert.equal(resolveGlobalStoreModel({ model: 'custom', customModel: 'seedream-custom' }), 'seedream-custom')
  assert.throws(() => globalStoreReferenceUrls({ ...recipe, portrait: { 原图: 'data:image/png;base64,AA==' } } as RecipeState), new RegExp(GLOBALSTORE_LOCAL_REFERENCE_ERROR.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  assert.throws(() => globalStoreReferenceUrls({ portrait: { 原图: 'blob:https://local/1' } } as RecipeState), /publicly reachable HTTPS URLs/)
  assert.throws(() => globalStoreReferenceUrls({ portrait: { 原图: 'http://cdn.example.com/a.png' } } as RecipeState), /publicly reachable HTTPS URLs/)
  assert.throws(() => globalStoreReferenceUrls({ extraImages: Array.from({ length: 11 }, (_, index) => ({ id: String(index), name: 'x', url: `https://cdn.example.com/${index}.png` })) } as RecipeState), /10/)
})

test('proxy allowlist includes GlobalStore and still rejects lookalike hosts', async () => {
  const seen: { url: string; authorization: string | null; method: string }[] = []
  globalThis.fetch = (async (url, init) => {
    seen.push({ url: String(url), authorization: new Headers(init?.headers).get('authorization'), method: init?.method || 'GET' })
    return json({ id: 'ok' })
  }) as typeof fetch
  const allowed = await handleProxy({ request: new Request('http://local/api/proxy', { method: 'POST', headers: { 'x-target-url': 'https://saas.globalstore.ai/kyyReactApiServer/v2/model-center/tasks', authorization: 'Bearer test-secret', 'content-type': 'application/json' }, body: '{}' }) })
  assert.equal(allowed.status, 200)
  assert.equal(seen[0].url, 'https://saas.globalstore.ai/kyyReactApiServer/v2/model-center/tasks')
  assert.equal(seen[0].authorization, 'Bearer test-secret')
  assert.equal(seen[0].method, 'POST')
  assert.equal((await handleProxy({ request: new Request('http://local/api/proxy', { headers: { 'x-target-url': 'https://saas.globalstore.ai.attacker.test/tasks' } }) })).status, 403)
  assert.equal((await handleProxy({ request: new Request('http://local/api/proxy', { headers: { 'x-target-url': 'https://evil.globalstore.ai/tasks' } }) })).status, 403)
})

test('submit persists the payload before the single POST and never retries an ambiguous create', async () => {
  const calls: string[] = []
  globalThis.fetch = (async (_url, init) => {
    calls.push('create')
    const headers = new Headers(init?.headers)
    assert.equal(headers.get('authorization'), 'Bearer test-secret')
    assert.equal(headers.get('x-target-url'), 'https://saas.globalstore.ai/kyyReactApiServer/v2/model-center/tasks')
    assert.equal(init?.method, 'POST')
    throw new TypeError('connection lost')
  }) as typeof fetch
  await assert.rejects(generateWithGlobalStore({
    recipe, prompt: 'test', config, onSubmitting: async (prepared) => {
      calls.push('persist')
      assert.equal(prepared.payload.model, GLOBALSTORE_MODEL)
      assert.equal(prepared.payload.reference_images[0], 'https://ai-portrait-gallery.pages.dev/img/face.png')
      assert.ok(!JSON.stringify(prepared).includes('test-secret'))
    },
  }), GlobalStoreUnknownError)
  assert.deepEqual(calls, ['persist', 'create'])
})

test('a local reference fails in English before any request, and a rejected create does not poll', async () => {
  let calls = 0
  globalThis.fetch = (async () => { calls++; return json({ id: 'should-not' }) }) as typeof fetch
  await assert.rejects(generateWithGlobalStore({
    recipe: { portrait: { 原图: 'data:image/png;base64,AA==' } } as RecipeState,
    prompt: 'test', config,
  }), /publicly reachable HTTPS URLs/)
  assert.equal(calls, 0)
  globalThis.fetch = (async () => json({ error: 'bad prompt' }, 422)) as typeof fetch
  await assert.rejects(generateWithGlobalStore({ recipe, prompt: 'test', config }), GlobalStoreRejectedError)
})

test('failed persistence after create reports the task id and does not poll', async () => {
  let calls = 0
  globalThis.fetch = (async () => { calls++; return json({ id: 'known-task', status: 'queued' }) }) as typeof fetch
  await assert.rejects(generateWithGlobalStore({ recipe, prompt: 'test', config, onSubmitted: async () => { throw new Error('storage-full') } }), /known-task/)
  assert.equal(calls, 1)
})

test('resume queries the original task and downloads through the same-origin result route', async () => {
  const calls: { url: string; authorization: string | null }[] = []
  globalThis.fetch = (async (url, init) => {
    const headers = new Headers(init?.headers)
    calls.push({ url: String(url), authorization: headers.get('authorization') })
    if (calls.length === 1) {
      assert.equal(init?.method, undefined)
      assert.equal(headers.get('x-target-url'), 'https://saas.globalstore.ai/kyyReactApiServer/v2/model-center/tasks/task-1')
      assert.equal(headers.get('authorization'), 'Bearer key')
      return json({ status: 'completed', image_url: '', result_url: 'https://cdn.example.com/out.png' })
    }
    const download = new URL(String(url), 'http://local')
    assert.equal(download.pathname, '/api/globalstore/result')
    assert.equal(download.searchParams.get('taskId'), 'task-1')
    assert.equal(download.searchParams.get('base'), GLOBALSTORE_BASE_URL)
    assert.equal(headers.get('authorization'), 'Bearer key')
    assert.equal(download.searchParams.has('result_url'), false)
    return new Response(png, { headers: { 'content-type': 'image/png' } })
  }) as typeof fetch
  const result = await resumeGlobalStoreTask({ task, apiKey: 'key' })
  assert.equal(result.providerUsed, 'globalstore')
  assert.equal(result.modelUsed, GLOBALSTORE_MODEL)
  assert.match(result.imageUrl, /^data:image\/png;base64,/)
  assert.equal(calls.length, 2)
  assert.equal(calls.some((call) => call.url.includes('cdn.example.com')), false)
})

test('failed status is terminal and a download error keeps the task id', async () => {
  globalThis.fetch = (async () => json({ status: 'failed', error: 'blocked' })) as typeof fetch
  await assert.rejects(resumeGlobalStoreTask({ task, apiKey: 'key' }), GlobalStoreTerminalError)
  let count = 0
  globalThis.fetch = (async () => {
    count++
    if (count === 1) return json({ status: 'completed', image_url: 'https://cdn.example.com/out.png' })
    return new Response('', { status: 503 })
  }) as typeof fetch
  await assert.rejects(resumeGlobalStoreTask({ task, apiKey: 'key' }), (error: unknown) => {
    assert.equal(error instanceof GlobalStoreTerminalError, false)
    assert.match(error instanceof Error ? error.message : '', /task-1/)
    return true
  })
  assert.equal(count, 4)
})

test('a completed task is recovered when the result route succeeds after one interruption', async () => {
  let count = 0
  globalThis.fetch = (async () => {
    count++
    if (count === 1) return json({ status: 'completed', result_url: 'https://cdn.example.com/out.png' })
    if (count === 2) throw new TypeError('Failed to fetch')
    return new Response(png, { headers: { 'content-type': 'image/png' } })
  }) as typeof fetch
  const result = await resumeGlobalStoreTask({ task, apiKey: 'key' })
  assert.match(result.imageUrl, /^data:image\/png;base64,/)
  assert.equal(count, 3)
})

test('same-origin result route re-queries the task and downloads without sending the key to the CDN', async () => {
  const seen: { url: string; authorization: string | null }[] = []
  globalThis.fetch = (async (url, init) => {
    const headers = new Headers(init?.headers)
    seen.push({ url: String(url), authorization: headers.get('authorization') })
    if (String(url).includes('/tasks/')) return json({ status: 'completed', result_url: 'https://cdn.example.com/redirect' })
    if (String(url) === 'https://cdn.example.com/redirect') {
      return new Response(null, { status: 302, headers: { location: 'https://cdn.example.com/out.png' } })
    }
    return new Response(png, { headers: { 'content-type': 'application/octet-stream' } })
  }) as typeof fetch
  const response = await handleGlobalStoreResult({
    request: new Request(`http://local/api/globalstore/result?taskId=mcp_78388d4121af448ba03a08f64e5e318b&base=${encodeURIComponent(GLOBALSTORE_BASE_URL)}&result_url=https://evil.example/steal.png`, {
      headers: { authorization: 'Bearer secret-key' },
    }),
  })
  assert.equal(response.status, 400)
  assert.equal(seen.length, 0)

  const ok = await handleGlobalStoreResult({
    request: new Request(`http://local/api/globalstore/result?taskId=mcp_78388d4121af448ba03a08f64e5e318b&base=${encodeURIComponent(GLOBALSTORE_BASE_URL)}`, {
      headers: { authorization: 'Bearer secret-key' },
    }),
  })
  assert.equal(ok.status, 200)
  assert.equal(ok.headers.get('content-type'), 'image/png')
  assert.equal(seen[0].url, `https://saas.globalstore.ai/kyyReactApiServer/v2/model-center/tasks/mcp_78388d4121af448ba03a08f64e5e318b`)
  assert.equal(seen[0].authorization, 'Bearer secret-key')
  assert.equal(seen[1].authorization, null)
  assert.equal(seen[2].url, 'https://cdn.example.com/out.png')
  assert.equal(seen[2].authorization, null)

  globalThis.fetch = (async () => json({ status: 'failed', error: 'blocked by policy' })) as typeof fetch
  const failed = await handleGlobalStoreResult({
    request: new Request('http://local/api/globalstore/result?taskId=task-1', { headers: { authorization: 'Bearer secret-key' } }),
  })
  assert.equal(failed.status, 409)
  assert.match(await failed.text(), /blocked by policy/)

  const denied = await handleGlobalStoreResult({
    request: new Request('http://local/api/globalstore/result?taskId=task-1&base=https://evil.example/api', { headers: { authorization: 'Bearer secret-key' } }),
  })
  assert.equal(denied.status, 403)
})

test('character generation calls GlobalStore and ignores base64 or collage settings', async () => {
  const { generateCharacterImage } = await import('../src/services/aiGenerator')
  const calls: { method: string; target: string; body: string }[] = []
  globalThis.fetch = (async (_url, init) => {
    const headers = new Headers(init?.headers)
    const target = headers.get('x-target-url') || String(_url)
    calls.push({ method: init?.method || 'GET', target, body: typeof init?.body === 'string' ? init.body : '' })
    if (init?.method === 'POST') return json({ id: 'routed-task', status: 'queued' })
    if (target.includes('/tasks/')) return json({ status: 'completed', result_url: 'https://cdn.example.com/out.png' })
    assert.equal(new URL(target, 'http://local').pathname, '/api/globalstore/result')
    assert.equal(headers.get('authorization'), 'Bearer test-secret')
    return new Response(png, { headers: { 'content-type': 'image/png' } })
  }) as typeof fetch
  const result = await generateCharacterImage({
    recipe: { portrait: null, costume: null, pose: null, extraImages: [{ id: 'e', name: 'ref', url: 'https://cdn.example.com/ref.png' }] },
    prompt: 'hello',
    config: { ...config, activeProvider: 'globalstore', imagePassMode: 'base64', sendStitchedSheet: true },
  })
  assert.equal(result.providerUsed, 'globalstore')
  assert.equal(result.modelUsed, GLOBALSTORE_MODEL)
  assert.equal(calls[0].method, 'POST')
  assert.equal(calls[0].target, 'https://saas.globalstore.ai/kyyReactApiServer/v2/model-center/tasks')
  assert.deepEqual(JSON.parse(calls[0].body).reference_images, ['https://cdn.example.com/ref.png'])
  assert.ok(calls.every((call) => !call.target.includes('/images/generations')))
  assert.match(result.imageUrl, /^data:image\/png;base64,/)
})

test('stored config gains GlobalStore defaults without dropping other provider keys', async () => {
  const { mergeStoredConfig, shouldEnableProxyByDefault } = await import('../src/store/studioConfig')
  const { taskHistoryId } = await import('../src/lib/generationTask')
  const cfg = mergeStoredConfig({ providers: { gpt: { apiKey: 'old-gpt-key' }, globalstore: { model: 'custom', customModel: 'my-seedream', apiKey: 'secret-gs' } }, globalstoreParams: { aspectRatio: 'nope', resolution: '2K' } })
  assert.equal(cfg.providers.gpt.apiKey, 'old-gpt-key')
  assert.equal(cfg.providers.globalstore.model, 'custom')
  assert.equal(cfg.providers.globalstore.customModel, 'my-seedream')
  assert.equal(cfg.providers.globalstore.apiKey, 'secret-gs')
  assert.equal(cfg.globalstoreParams.aspectRatio, '1:1')
  assert.equal(cfg.globalstoreParams.resolution, '2K')
  assert.equal(shouldEnableProxyByDefault('globalstore'), true)
  assert.equal(taskHistoryId(task), `globalstore:${GLOBALSTORE_BASE_URL}:task-1`)
  const { snapshotGeneration } = await import('../src/lib/generationSnapshot')
  const snapshot = await snapshotGeneration({ portrait: null, costume: null, pose: null }, cfg, 'prompt')
  assert.equal(snapshot.models.globalstore.customModel, 'my-seedream')
  assert.ok(!JSON.stringify(snapshot).includes('secret-'))
  assert.ok(!JSON.stringify(snapshot).includes('apiKey'))
})
