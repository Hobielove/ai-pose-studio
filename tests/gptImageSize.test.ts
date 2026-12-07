import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  GPT_IMAGE_DEFAULT_SIZE,
  GPT_IMAGE_FLEXIBLE_SIZES,
  GPT_IMAGE_LEGACY_SIZES,
  coerceGptImageSize,
  gptImageAllowsCustomSize,
  gptImageCustomSizeError,
  gptImageSizeOptions,
  isExperimentalGptImageSize,
} from '../src/lib/gptImageSize'

test('gpt-image-1 family only accepts the four standard sizes', () => {
  for (const model of ['gpt-image-1', 'gpt-image-1.5', 'gpt-image-1-mini', 'gpt-image-1.5-2025-12-16', 'gpt-image-1-2025-04-15']) {
    assert.equal(gptImageAllowsCustomSize(model), false)
    assert.deepEqual(gptImageSizeOptions(model), GPT_IMAGE_LEGACY_SIZES)
    for (const size of ['auto', '1024x1024', '1024x1536', '1536x1024']) {
      assert.equal(coerceGptImageSize(model, size), size)
    }
    for (const size of ['1536x864', '2048x2048', '3840x2160', '2160x3840', '256x256', '512x512', '1792x1024', '1024x1792']) {
      assert.equal(coerceGptImageSize(model, size), GPT_IMAGE_DEFAULT_SIZE)
    }
  }
})

test('gpt-image-2 and Sunburst/Flare models accept official presets and validated custom sizes', () => {
  for (const model of [
    'gpt-image-2',
    'gpt-image-2-2026-04-21',
    'gpt-image-2.5',
    'gpt-image-2.5-sunburst',
    'gpt-image-2.5-flare',
    'gpt-image-2.5-sunburst-2026-09-08',
    'gpt-image-2.5-flare-2026-09-08',
    'gpt-image-2.6-sunburst',
    'gpt-image-2.6-flare',
  ]) {
    assert.equal(gptImageAllowsCustomSize(model), true)
    assert.deepEqual(gptImageSizeOptions(model), GPT_IMAGE_FLEXIBLE_SIZES)
    assert.equal(coerceGptImageSize(model, '1536x864'), '1536x864')
    assert.equal(coerceGptImageSize(model, '2048x2048'), '2048x2048')
    assert.equal(coerceGptImageSize(model, '3840x2160'), '3840x2160')
    assert.equal(coerceGptImageSize(model, '2160x3840'), '2160x3840')
  }
  assert.equal(gptImageCustomSizeError('1536x864'), null)
  assert.equal(gptImageCustomSizeError('512x512'), '总像素须在 655360 到 8294400 之间')
  assert.equal(gptImageCustomSizeError('256x256'), '总像素须在 655360 到 8294400 之间')
  assert.equal(GPT_IMAGE_FLEXIBLE_SIZES.includes('1792x1024'), false)
  assert.equal(GPT_IMAGE_FLEXIBLE_SIZES.includes('1024x1792'), false)
  assert.equal(GPT_IMAGE_FLEXIBLE_SIZES.includes('512x512'), false)
  assert.equal(gptImageCustomSizeError('1792x1024'), null)
  assert.equal(gptImageCustomSizeError('1024x1792'), null)
  assert.equal(gptImageCustomSizeError('3840x1216'), '长短边比例不能超过 3:1')
  assert.equal(gptImageCustomSizeError('4000x2048'), '单边不能超过 3840')
  assert.equal(gptImageCustomSizeError('1536x'), '请使用 WIDTHxHEIGHT，例如 1536x864')
  assert.equal(isExperimentalGptImageSize('2048x2048'), true)
  assert.equal(isExperimentalGptImageSize('3840x2160'), true)
  assert.equal(isExperimentalGptImageSize('2160x3840'), true)
  assert.equal(isExperimentalGptImageSize('2048x1152'), false)
  assert.equal(isExperimentalGptImageSize('1536x864'), false)
  assert.equal(isExperimentalGptImageSize('1024x1536'), false)
})

test('unknown model ids do not gain custom sizes', () => {
  assert.equal(gptImageAllowsCustomSize('my-gpt-image'), false)
  assert.equal(gptImageAllowsCustomSize(''), false)
  assert.equal(coerceGptImageSize('my-gpt-image', '2048x2048'), GPT_IMAGE_DEFAULT_SIZE)
  assert.equal(coerceGptImageSize('gpt-image-2.6-sunburst', undefined), GPT_IMAGE_DEFAULT_SIZE)
})
