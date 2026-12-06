import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { GptParams } from '../src/types/gallery'
import {
  GPT_DEFAULT_SIZE,
  gptAspectFromSize,
  gptResolutionFromSize,
  gptResolutionOptionLabel,
  gptSizeForAspect,
  gptSizeForResolution,
} from '../src/lib/gptImageSize'

const root = join(import.meta.dirname, '..')
const studio = readFileSync(join(root, 'src/routes/studio.tsx'), 'utf8')
const advancedAt = studio.indexOf('展开的高级协议专属参数')
const basic = studio.slice(0, advancedAt)
const advanced = studio.slice(advancedAt)
const sizes: GptParams['size'][] = ['1024x1536', '1024x1024', '1536x1024', 'auto']

test('stored GPT sizes round-trip through the main-row aspect and resolution controls', () => {
  for (const size of sizes) {
    const aspect = gptAspectFromSize(size)
    const resolution = gptResolutionFromSize(size)
    assert.equal(gptSizeForAspect(aspect), size)
    assert.equal(gptSizeForResolution(size, resolution), size)
    assert.equal(resolution === 'auto', size === 'auto')
  }
  assert.equal(gptSizeForResolution('auto', '1K'), GPT_DEFAULT_SIZE)
  assert.equal(gptSizeForAspect('nope'), 'auto')
  assert.equal(gptSizeForResolution('1024x1024', 'auto'), 'auto')
  assert.equal(gptResolutionOptionLabel('1536x1024'), '1K · 1536x1024')
  assert.equal(gptResolutionOptionLabel('auto'), `1K · ${GPT_DEFAULT_SIZE}`)
})

test('the default GPT size is the 2:3 1K frame', async () => {
  const { DEFAULT_API_CONFIG } = await import('../src/store/studioConfig')
  assert.equal(DEFAULT_API_CONFIG.gptParams.size, GPT_DEFAULT_SIZE)
  assert.equal(DEFAULT_API_CONFIG.gptParams.size, '1024x1536')
})

test('output geometry stays in the main model row and provider-only options stay advanced', () => {
  assert.ok(advancedAt > 0)
  const styleAt = basic.indexOf("t('画风预设')")
  assert.ok(styleAt > basic.indexOf("t('输出比例')"))
  assert.ok(styleAt > basic.lastIndexOf("t('输出尺寸')"))
  for (const label of ["t('输出比例')", "t('分辨率')", "t('输出尺寸')", "t('画风预设')"]) {
    assert.ok(basic.includes(label), `main row missing ${label}`)
  }
  for (const label of ["t('输出比例')", "t('分辨率')", "t('输出尺寸')", "t('宽高比 (aspectRatio)')", "t('分辨率 (imageSize)')", "t('输出尺寸 (size)')"]) {
    assert.equal(advanced.includes(label), false, `${label} should not be advanced-only`)
  }
  for (const label of [
    "t('调用端点 (endpointMode)')",
    "t('渲染质量 (quality)')",
    "t('参考还原度 (input_fidelity)')",
    "t('背景模式 (background)')",
    "t('图片格式 (output_format)')",
    "t('Gemini 协议模式')",
    "t('提示词扩写 (prompt_extend)')",
    "t('反向提示词 (negative_prompt)')",
    "t('组图模式 (sequential)')",
    "t('返回格式 (response_format)')",
    "t('图片传参方式')",
    "t('附带合成拼图')",
  ]) {
    assert.ok(advanced.includes(label), `advanced panel missing ${label}`)
  }
  assert.ok(basic.includes('value="1024*1536"'))
  assert.ok(basic.includes('value="2K"'))
  assert.equal(advanced.includes('value="1024*1536"'), false)
  assert.equal(advanced.includes('value="1024x1536"'), false)
  const gptMain = basic.slice(basic.indexOf("activeProvider === 'gpt'"), basic.indexOf("activeProvider === 'qwen'"))
  assert.match(gptMain, /updateGptParams\(\{ size:/)
  assert.doesNotMatch(gptMain, /aspect_ratio|aspectRatio|resolution:/)
})
