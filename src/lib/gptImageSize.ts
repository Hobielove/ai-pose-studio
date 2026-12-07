/** Official GPT Image sizes. See the OpenAI image generation guide and Images API reference. */

export const GPT_IMAGE_DEFAULT_SIZE = '1024x1536'
export const GPT_IMAGE_CUSTOM_VALUE = '__gpt_custom_size__'
export const GPT_IMAGE_MIN_PIXELS = 655_360
export const GPT_IMAGE_MAX_PIXELS = 8_294_400
export const GPT_IMAGE_EXPERIMENTAL_PIXELS = 3_686_400
export const GPT_IMAGE_MAX_EDGE = 3840

/** gpt-image-1, 1.5, and 1-mini, including dated snapshots. */
export const GPT_IMAGE_LEGACY_SIZES = ['1024x1536', '1024x1024', '1536x1024', 'auto'] as const

/** Popular sizes documented for gpt-image-2 and later flexible models. */
export const GPT_IMAGE_FLEXIBLE_SIZES = [
  '1024x1536',
  '1024x1024',
  '1536x1024',
  '2048x1152',
  '2048x2048',
  '3840x2160',
  '2160x3840',
  'auto',
] as const

const FLEXIBLE_MODEL = /^gpt-image-2(?:-\d{4}-\d{2}-\d{2})?$|^gpt-image-2\.5(?:-(?:sunburst|flare))?(?:-\d{4}-\d{2}-\d{2})?$|^gpt-image-2\.6(?:-(?:sunburst|flare))?(?:-\d{4}-\d{2}-\d{2})?$/

export function gptImageAllowsCustomSize(model: string): boolean {
  return FLEXIBLE_MODEL.test(model.trim())
}

export function gptImageSizeOptions(model: string): readonly string[] {
  return gptImageAllowsCustomSize(model) ? GPT_IMAGE_FLEXIBLE_SIZES : GPT_IMAGE_LEGACY_SIZES
}

export function parseGptImageSize(size: string): { width: number; height: number } | null {
  const match = /^(\d+)x(\d+)$/.exec(size.trim())
  if (!match) return null
  return { width: Number(match[1]), height: Number(match[2]) }
}

/** Empty when the size is a valid flexible-model value, including auto. */
export function gptImageCustomSizeError(size: string): string | null {
  if (size.trim() === 'auto') return null
  const parsed = parseGptImageSize(size)
  if (!parsed) return '请使用 WIDTHxHEIGHT，例如 1536x864'
  const { width, height } = parsed
  if (width < 16 || height < 16 || width % 16 !== 0 || height % 16 !== 0) return '宽和高都必须是 16 的倍数'
  if (width > GPT_IMAGE_MAX_EDGE || height > GPT_IMAGE_MAX_EDGE) return '单边不能超过 3840'
  const long = Math.max(width, height)
  const short = Math.min(width, height)
  if (long > short * 3) return '长短边比例不能超过 3:1'
  const pixels = width * height
  if (pixels < GPT_IMAGE_MIN_PIXELS || pixels > GPT_IMAGE_MAX_PIXELS) return '总像素须在 655360 到 8294400 之间'
  return null
}

export function isExperimentalGptImageSize(size: string): boolean {
  const parsed = parseGptImageSize(size)
  if (!parsed) return false
  return parsed.width * parsed.height > GPT_IMAGE_EXPERIMENTAL_PIXELS
}

export function isGptImageSizeAllowed(model: string, size: string): boolean {
  const value = size.trim()
  if ((GPT_IMAGE_LEGACY_SIZES as readonly string[]).includes(value)) return true
  if (!gptImageAllowsCustomSize(model)) return false
  return gptImageCustomSizeError(value) === null
}

/** Keep a valid size. An unsupported saved size becomes the portrait default. */
export function coerceGptImageSize(model: string, size: string | undefined): string {
  if (size && isGptImageSizeAllowed(model, size)) return size.trim()
  return GPT_IMAGE_DEFAULT_SIZE
}
