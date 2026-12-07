import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  GEMINI_COMMON_ASPECTS,
  GEMINI_EXTENDED_ASPECTS,
  GEMINI_FLASH31_SIZES,
  GEMINI_STANDARD_SIZES,
  coerceGeminiAspect,
  coerceGeminiImageSize,
  geminiAspectOptions,
  geminiImageSizeOptions,
  geminiSendsImageSize,
} from '../src/lib/geminiImageSize'
import {
  QWEN_LEGACY_SIZES,
  QWEN_RECOMMENDED_SIZES,
  coerceQwenImageSize,
  qwenImageAllowsCustomSize,
  qwenImageCustomSizeError,
  qwenImageSizeOptions,
  qwenSizeForRequest,
} from '../src/lib/qwenImageSize'
import {
  DOUBAO_4_SIZES,
  DOUBAO_5_SIZES,
  DOUBAO_SAFE_SIZES,
  coerceDoubaoImageSize,
  doubaoImageAllowsCustomSize,
  doubaoImageCustomSizeError,
  doubaoImageSizeOptions,
} from '../src/lib/doubaoImageSize'
import { GPT_IMAGE_FLEXIBLE_SIZES, GPT_IMAGE_LEGACY_SIZES, coerceGptImageSize } from '../src/lib/gptImageSize'

test('Gemini aspect ratios and image sizes follow the official model family', () => {
  for (const model of ['gemini-3.1-flash-image-preview', 'gemini-3.1-flash-image']) {
    assert.deepEqual(geminiAspectOptions(model), GEMINI_EXTENDED_ASPECTS)
    assert.deepEqual(geminiImageSizeOptions(model), GEMINI_FLASH31_SIZES)
    assert.equal(coerceGeminiImageSize(model, '0.5K'), '0.5K')
  }
  assert.deepEqual(geminiAspectOptions('gemini-nano-banana-2.1'), GEMINI_EXTENDED_ASPECTS)
  assert.deepEqual(geminiImageSizeOptions('gemini-nano-banana-2.1'), GEMINI_STANDARD_SIZES)
  assert.equal(coerceGeminiImageSize('gemini-nano-banana-2.1', '0.5K'), '2K')
  for (const model of ['gemini-3-pro-image-preview', 'gemini-3-pro-image', 'gemini-3.1-flash-lite-image']) {
    assert.deepEqual(geminiAspectOptions(model), GEMINI_COMMON_ASPECTS)
    assert.deepEqual(geminiImageSizeOptions(model), GEMINI_STANDARD_SIZES)
    assert.equal(coerceGeminiAspect(model, '1:8'), '3:4')
    assert.equal(coerceGeminiAspect(model, '21:9'), '21:9')
  }
  for (const model of ['gemini-2.5-flash-image', 'gemini-2.5-flash-image-preview', 'my-gemini']) {
    assert.deepEqual(geminiAspectOptions(model), GEMINI_COMMON_ASPECTS)
    assert.deepEqual(geminiImageSizeOptions(model), [])
    assert.equal(geminiSendsImageSize(model), false)
    assert.equal(coerceGeminiAspect(model, '1:4'), '3:4')
    assert.equal(coerceGeminiAspect(model, '4:5'), '4:5')
  }
  assert.equal(GEMINI_EXTENDED_ASPECTS.includes('1:4'), true)
  assert.equal(GEMINI_COMMON_ASPECTS.includes('8:1'), false)
})

test('Qwen 2.0/2.1/3.0 accept official recommended sizes and validated custom 宽*高', () => {
  for (const model of ['qwen-image-3.0-pro', 'qwen-image-2.1-pro', 'qwen-image-2.1-turbo', 'qwen-image-2.0-pro', 'qwen-image-2.0-pro-2026-04-22', 'qwen-image-3.0']) {
    assert.equal(qwenImageAllowsCustomSize(model), true)
    assert.deepEqual(qwenImageSizeOptions(model), QWEN_RECOMMENDED_SIZES)
    assert.equal(coerceQwenImageSize(model, '2048*2048'), '2048*2048')
    assert.equal(coerceQwenImageSize(model, '2688*1536'), '2688*1536')
    assert.equal(coerceQwenImageSize(model, '1536*2688'), '1536*2688')
    assert.equal(coerceQwenImageSize(model, '2368*1728'), '2368*1728')
    assert.equal(coerceQwenImageSize(model, '1728*2368'), '1728*2368')
    assert.equal(qwenSizeForRequest(model, 'auto'), undefined)
  }
  assert.equal(qwenImageCustomSizeError('1024*1536'), null)
  assert.equal(qwenImageCustomSizeError('256*256'), '总像素须在 262144 到 4194304 之间')
  assert.equal(qwenImageCustomSizeError('4096*256'), '长短边比例不能超过 8:1')
  assert.equal(qwenImageCustomSizeError('1024x1536'), '请使用 宽*高，例如 1024*1536')
  assert.equal(qwenImageAllowsCustomSize('qwen-image-edit-plus'), false)
  assert.deepEqual(qwenImageSizeOptions('qwen-image-edit-plus'), QWEN_LEGACY_SIZES)
  assert.equal(coerceQwenImageSize('qwen-image-edit-plus', '2048*2048'), '1024*1536')
  assert.equal(qwenSizeForRequest('qwen-image-edit-plus', 'auto'), '1024*1536')
})

test('Doubao size presets and custom pixels follow Seedream 4.0, 5.0, and 5.5', () => {
  for (const model of ['doubao-seedream-5-0', 'doubao-seedream-5-0-lite', 'doubao-seedream-5-0-pro-260628', 'doubao-seedream-5-0-flash-260915']) {
    assert.deepEqual(doubaoImageSizeOptions(model), DOUBAO_5_SIZES)
    assert.equal(doubaoImageSizeOptions(model).includes('4K'), false)
    assert.equal(coerceDoubaoImageSize(model, '4K'), '2K')
    assert.equal(coerceDoubaoImageSize(model, '2048x2048'), '2048x2048')
    assert.equal(doubaoImageCustomSizeError(model, '2880x2880'), '总像素须在 921600 到 4624220 之间')
    assert.equal(doubaoImageCustomSizeError(model, '2048x1024'), null)
  }
  assert.deepEqual(doubaoImageSizeOptions('doubao-seedream-5-5-261028'), DOUBAO_5_SIZES)
  assert.equal(doubaoImageCustomSizeError('doubao-seedream-5-5-261028', '3840x2160'), null)
  assert.equal(doubaoImageCustomSizeError('doubao-seedream-5-5-261028', '4096x4096'), '总像素须在 921600 到 8294400 之间')
  for (const model of ['doubao-seedream-4-0-250828', 'doubao-seedream-4-0-20260415', 'doubao-seedream-4-5-251128']) {
    assert.deepEqual(doubaoImageSizeOptions(model), DOUBAO_4_SIZES)
    assert.equal(coerceDoubaoImageSize(model, '4K'), '4K')
    assert.equal(coerceDoubaoImageSize(model, '1.5K'), '2K')
    assert.equal(doubaoImageCustomSizeError(model, '4096x4096'), null)
    assert.equal(doubaoImageCustomSizeError(model, '800x800'), '总像素须在 921600 到 16777216 之间')
  }
  assert.equal(doubaoImageAllowsCustomSize('doubao-seededit-3-0-i2i-250628'), false)
  assert.deepEqual(doubaoImageSizeOptions('doubao-seededit-3-0-i2i-250628'), DOUBAO_SAFE_SIZES)
  assert.equal(coerceDoubaoImageSize('doubao-seededit-3-0-i2i-250628', '4K'), '2K')
  assert.equal(doubaoImageCustomSizeError('doubao-seedream-4-0-250828', '1600x600'), null)
  assert.equal(doubaoImageCustomSizeError('doubao-seedream-4-0-250828', '100x3200'), '宽高比须在 1:16 到 16:1 之间')
})

test('GPT Image size behavior stays on the official split', () => {
  assert.deepEqual(coerceGptImageSize('gpt-image-1.5', '2048x2048'), '1024x1536')
  assert.equal(coerceGptImageSize('gpt-image-2.6-sunburst', '1536x864'), '1536x864')
  assert.equal(GPT_IMAGE_LEGACY_SIZES.includes('1024x1536'), true)
  assert.equal(GPT_IMAGE_FLEXIBLE_SIZES.includes('3840x2160'), true)
})
