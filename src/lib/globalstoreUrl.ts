export const GLOBALSTORE_BASE_URL = 'https://saas.globalstore.ai/kyyReactApiServer'
const TASKS_PATH = '/v2/model-center/tasks'

/** Normalize a configurable base. The documented root already contains `/kyyReactApiServer`; the tasks path is appended. */
export function globalStoreBaseUrl(value: string): string {
  const raw = (value.trim() || GLOBALSTORE_BASE_URL).replace(/\/+$/, '')
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error('[GlobalStore] Base URL 无效，请填写 HTTPS 地址')
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('[GlobalStore] Base URL 必须是不含账号密码的 HTTPS 地址')
  }
  const path = url.pathname.replace(/\/+$/, '')
  const marker = path.indexOf(TASKS_PATH)
  url.pathname = marker >= 0 ? (path.slice(0, marker) || '/') : (path || '/')
  url.search = ''
  url.hash = ''
  return url.toString().replace(/\/+$/, '')
}

export function globalStoreTaskEndpoint(base: string, taskId?: string): string {
  const root = globalStoreBaseUrl(base)
  const path = taskId ? `${TASKS_PATH}/${encodeURIComponent(taskId)}` : TASKS_PATH
  return `${root}${path}`
}
