/** Official Gemini / Nano Banana output geometry. See https://ai.google.dev/gemini-api/docs/image-generation */

export const GEMINI_DEFAULT_ASPECT = '3:4'
export const GEMINI_DEFAULT_IMAGE_SIZE = '2K'

/** Shared by Gemini 2.5 Flash Image and Gemini 3 Pro Image. */
export const GEMINI_COMMON_ASPECTS = ['3:4', '9:16', '2:3', '4:5', '1:1', '4:3', '16:9', '3:2', '5:4', '21:9'] as const

/** Nano Banana 2.1 and Gemini 3.1 Flash Image add the extreme ratios. */
export const GEMINI_EXTENDED_ASPECTS = [...GEMINI_COMMON_ASPECTS, '1:4', '1:8', '4:1', '8:1'] as const

export const GEMINI_STANDARD_SIZES = ['1K', '2K', '4K'] as const
/** 512px is documented as 0.5K and is only valid for Gemini 3.1 Flash Image. */
export const GEMINI_FLASH31_SIZES = ['0.5K', '1K', '2K', '4K'] as const

const FLASH31 = /^gemini-3\.1-flash-image(?:-preview)?(?:-\d{4}-\d{2}-\d{2})?$/
const NANO21 = /^gemini-nano-banana-2\.1(?:-\d{4}-\d{2}-\d{2})?$/
const PRO = /^gemini-3-pro-image(?:-preview)?(?:-\d{4}-\d{2}-\d{2})?$/
const FLASH25 = /^gemini-2\.5-flash-image(?:-preview)?(?:-\d{4}-\d{2}-\d{2})?$/
const OTHER_GEMINI3 = /^gemini-3(?:\.\d+)?-/

export type GeminiImageFamily = 'flash31' | 'nano21' | 'pro' | 'flash25' | 'unknown'

export function geminiImageFamily(model: string): GeminiImageFamily {
  const id = model.trim()
  if (FLASH31.test(id)) return 'flash31'
  if (NANO21.test(id)) return 'nano21'
  if (PRO.test(id)) return 'pro'
  if (FLASH25.test(id)) return 'flash25'
  if (OTHER_GEMINI3.test(id)) return 'pro'
  return 'unknown'
}

export function geminiAspectOptions(model: string): readonly string[] {
  const family = geminiImageFamily(model)
  return family === 'flash31' || family === 'nano21' ? GEMINI_EXTENDED_ASPECTS : GEMINI_COMMON_ASPECTS
}

/** Empty when the model has a single documented resolution and imageSize must be omitted. */
export function geminiImageSizeOptions(model: string): readonly string[] {
  const family = geminiImageFamily(model)
  if (family === 'flash31') return GEMINI_FLASH31_SIZES
  if (family === 'pro' || family === 'nano21') return GEMINI_STANDARD_SIZES
  return []
}

export function geminiSendsImageSize(model: string): boolean {
  return geminiImageSizeOptions(model).length > 0
}

export function coerceGeminiAspect(model: string, aspect: string | undefined): string {
  if (aspect && geminiAspectOptions(model).includes(aspect)) return aspect
  return GEMINI_DEFAULT_ASPECT
}

export function coerceGeminiImageSize(model: string, size: string | undefined): string {
  const options = geminiImageSizeOptions(model)
  if (size && options.includes(size)) return size
  return GEMINI_DEFAULT_IMAGE_SIZE
}
