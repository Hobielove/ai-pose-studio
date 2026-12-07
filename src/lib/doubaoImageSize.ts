/** Official Doubao Seedream sizes. See https://docs.volcengine.com/docs/ark/image-generation-api */

export const DOUBAO_DEFAULT_SIZE = '2K'
export const DOUBAO_CUSTOM_VALUE = '__doubao_custom_size__'
export const DOUBAO_MIN_PIXELS = 921_600
export const DOUBAO_5_0_MAX_PIXELS = 4_624_220
export const DOUBAO_5_5_MAX_PIXELS = 8_294_400
export const DOUBAO_4_MAX_PIXELS = 16_777_216

/** Seedream 5.0-pro / 5.0-flash and 5.5 tiers, plus documented 2K portrait and square examples. */
export const DOUBAO_5_SIZES = ['2K', '1.5K', '1K', '2048x2048', '1776x2368', '1664x2496'] as const

/**
 * Seedream 4.0 tiers. Seedream 4.5 is no longer listed separately; the 2025
 * release note points it at this 4.0 guide. 1K stays available for that reason.
 */
export const DOUBAO_4_SIZES = ['2K', '4K', '1K', '2048x2048', '1728x2304', '1664x2496'] as const

/** Sizes that stay inside every documented family's pixel and ratio limits. */
export const DOUBAO_SAFE_SIZES = ['2K', '2048x2048', '1728x2304', '1664x2496'] as const

const FAMILY_55 = /^doubao-seedream-5-5(?:-\d{6,8})?$/
const FAMILY_50 = /^doubao-seedream-5-0(?:-(?:lite|pro|flash))?(?:-\d{6,8})?$/
const FAMILY_4 = /^doubao-seedream-4-[05](?:-\d{6,8}|-\d{4}-\d{2}-\d{2})?$/

export type DoubaoSizeFamily = '5.5' | '5.0' | '4.0' | 'unknown'

export function doubaoSizeFamily(model: string): DoubaoSizeFamily {
  const id = model.trim()
  if (FAMILY_55.test(id)) return '5.5'
  if (FAMILY_50.test(id)) return '5.0'
  if (FAMILY_4.test(id)) return '4.0'
  return 'unknown'
}

export function doubaoImageAllowsCustomSize(model: string): boolean {
  return doubaoSizeFamily(model) !== 'unknown'
}

export function doubaoImageSizeOptions(model: string): readonly string[] {
  const family = doubaoSizeFamily(model)
  if (family === '5.5' || family === '5.0') return DOUBAO_5_SIZES
  if (family === '4.0') return DOUBAO_4_SIZES
  return DOUBAO_SAFE_SIZES
}

export function doubaoMaxPixels(model: string): number {
  const family = doubaoSizeFamily(model)
  if (family === '5.5') return DOUBAO_5_5_MAX_PIXELS
  if (family === '5.0') return DOUBAO_5_0_MAX_PIXELS
  return DOUBAO_4_MAX_PIXELS
}

export function parseDoubaoImageSize(size: string): { width: number; height: number } | null {
  const match = /^(\d+)x(\d+)$/.exec(size.trim())
  if (!match) return null
  return { width: Number(match[1]), height: Number(match[2]) }
}

export function doubaoImageCustomSizeError(model: string, size: string): string | null {
  const parsed = parseDoubaoImageSize(size)
  if (!parsed) return '请使用 宽x高，例如 2048x2048'
  const { width, height } = parsed
  if (width < 1 || height < 1) return '请使用 宽x高，例如 2048x2048'
  const ratio = width / height
  if (ratio < 1 / 16 || ratio > 16) return '宽高比须在 1:16 到 16:1 之间'
  const pixels = width * height
  const max = doubaoMaxPixels(model)
  if (pixels < DOUBAO_MIN_PIXELS || pixels > max) {
    if (max === DOUBAO_5_0_MAX_PIXELS) return '总像素须在 921600 到 4624220 之间'
    if (max === DOUBAO_5_5_MAX_PIXELS) return '总像素须在 921600 到 8294400 之间'
    return '总像素须在 921600 到 16777216 之间'
  }
  return null
}

export function isDoubaoImageSizeAllowed(model: string, size: string): boolean {
  const value = size.trim()
  if ((doubaoImageSizeOptions(model) as readonly string[]).includes(value)) return true
  if (!doubaoImageAllowsCustomSize(model)) return false
  return doubaoImageCustomSizeError(model, value) === null
}

export function doubaoImageSizeHint(model: string): string {
  const family = doubaoSizeFamily(model)
  if (family === '5.0') return '总像素须在 921600 到 4624220 之间，宽高比须在 1:16 到 16:1 之间。'
  if (family === '5.5') return '总像素须在 921600 到 8294400 之间，宽高比须在 1:16 到 16:1 之间。16:9 最高规格为 3840x2160。'
  return '总像素须在 921600 到 16777216 之间，宽高比须在 1:16 到 16:1 之间。'
}

export function coerceDoubaoImageSize(model: string, size: string | undefined): string {
  if (size && isDoubaoImageSizeAllowed(model, size)) return size.trim()
  return DOUBAO_DEFAULT_SIZE
}
