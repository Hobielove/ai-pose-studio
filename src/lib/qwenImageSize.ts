/** Official Qwen-Image sizes for the DashScope protocol (宽*高). */

export const QWEN_DEFAULT_SIZE = '1024*1536'
export const QWEN_AUTO_SIZE = 'auto'
export const QWEN_CUSTOM_VALUE = '__qwen_custom_size__'
export const QWEN_MIN_PIXELS = 512 * 512
export const QWEN_MAX_PIXELS = 2048 * 2048

/**
 * Recommended sizes from the Qwen text-to-image guide (2K) and the Qwen image-edit
 * size table. All of them sit inside the 512*512–2048*2048 and 1:8–8:1 limits.
 */
export const QWEN_RECOMMENDED_SIZES = [
  '1024*1536',
  '1728*2368',
  '1536*2688',
  '2048*2048',
  '2368*1728',
  '2688*1536',
  '768*1152',
  '960*1280',
  '1080*1440',
  '720*1280',
  '1080*1920',
  '1024*1024',
  '1536*1536',
  '1152*768',
  '1536*1024',
  '1280*960',
  '1440*1080',
  '1280*720',
  '1920*1080',
  '1344*576',
  '2048*872',
  'auto',
] as const

/** Sizes already used for models whose current official page does not document custom size. */
export const QWEN_LEGACY_SIZES = ['1024*1536', '928*1664', '1328*1328', '1664*928'] as const

const FLEXIBLE_MODEL = /^qwen-image-(?:2\.0|2\.1|3\.0)(?:-(?:pro|turbo))?(?:-\d{4}-\d{2}-\d{2})?$/

export function qwenImageAllowsCustomSize(model: string): boolean {
  return FLEXIBLE_MODEL.test(model.trim())
}

export function qwenImageSizeOptions(model: string): readonly string[] {
  return qwenImageAllowsCustomSize(model) ? QWEN_RECOMMENDED_SIZES : QWEN_LEGACY_SIZES
}

export function parseQwenImageSize(size: string): { width: number; height: number } | null {
  const match = /^(\d+)\*(\d+)$/.exec(size.trim())
  if (!match) return null
  return { width: Number(match[1]), height: Number(match[2]) }
}

export function qwenImageCustomSizeError(size: string): string | null {
  if (size.trim() === QWEN_AUTO_SIZE) return null
  const parsed = parseQwenImageSize(size)
  if (!parsed) return '请使用 宽*高，例如 1024*1536'
  const { width, height } = parsed
  if (width < 1 || height < 1) return '请使用 宽*高，例如 1024*1536'
  const long = Math.max(width, height)
  const short = Math.min(width, height)
  if (long > short * 8) return '长短边比例不能超过 8:1'
  const pixels = width * height
  if (pixels < QWEN_MIN_PIXELS || pixels > QWEN_MAX_PIXELS) return '总像素须在 262144 到 4194304 之间'
  return null
}

export function isQwenImageSizeAllowed(model: string, size: string): boolean {
  const value = size.trim()
  if ((qwenImageSizeOptions(model) as readonly string[]).includes(value)) return true
  if (!qwenImageAllowsCustomSize(model)) return false
  return qwenImageCustomSizeError(value) === null
}

export function coerceQwenImageSize(model: string, size: string | undefined): string {
  if (size && isQwenImageSizeAllowed(model, size)) return size.trim()
  return QWEN_DEFAULT_SIZE
}

/** DashScope omits size for auto. OpenAI-compatible `x` sizes are not used by this client. */
export function qwenSizeForRequest(model: string, size: string | undefined): string | undefined {
  const value = coerceQwenImageSize(model, size)
  return value === QWEN_AUTO_SIZE ? undefined : value
}
