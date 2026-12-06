import type { GptParams } from '@/types/gallery'

/** Sizes this app already sends for every GPT Image model.
 * The API has a single `size` field (no separate aspect ratio or resolution).
 * These four values are the shared set: three 1K frames plus `auto`.
 */
export const GPT_ASPECT_RATIOS = ['2:3', '1:1', '3:2', 'auto'] as const
export type GptAspectRatio = (typeof GPT_ASPECT_RATIOS)[number]

const GPT_SIZE_BY_ASPECT = {
  '2:3': '1024x1536',
  '1:1': '1024x1024',
  '3:2': '1536x1024',
} as const satisfies Record<Exclude<GptAspectRatio, 'auto'>, GptParams['size']>

/** Portrait 2:3, matching the stored default in studio config. */
export const GPT_DEFAULT_SIZE: GptParams['size'] = GPT_SIZE_BY_ASPECT['2:3']

export function gptAspectFromSize(size: GptParams['size']): GptAspectRatio {
  if (size === '1024x1536') return '2:3'
  if (size === '1024x1024') return '1:1'
  if (size === '1536x1024') return '3:2'
  return 'auto'
}

export function gptResolutionFromSize(size: GptParams['size']): '1K' | 'auto' {
  return size === 'auto' ? 'auto' : '1K'
}

/** Closed-state label for the 1K choice, including the exact `size` that will be submitted. */
export function gptResolutionOptionLabel(size: GptParams['size']): string {
  const aspect = gptAspectFromSize(size)
  const pixels = aspect === 'auto' ? GPT_DEFAULT_SIZE : size
  return `1K · ${pixels}`
}

export function gptSizeForAspect(aspect: string): GptParams['size'] {
  if (aspect === '2:3' || aspect === '1:1' || aspect === '3:2') return GPT_SIZE_BY_ASPECT[aspect]
  return 'auto'
}

export function gptSizeForResolution(current: GptParams['size'], resolution: string): GptParams['size'] {
  if (resolution !== '1K') return 'auto'
  const aspect = gptAspectFromSize(current)
  return aspect === 'auto' ? GPT_DEFAULT_SIZE : GPT_SIZE_BY_ASPECT[aspect]
}
