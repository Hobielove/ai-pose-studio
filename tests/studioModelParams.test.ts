import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const studio = readFileSync(join(import.meta.dirname, '..', 'src/routes/studio.tsx'), 'utf8')
const modelAt = studio.indexOf('2. 协议、模型与可折叠高级参数')
const advancedAt = studio.indexOf('展开的高级协议专属参数')
const basic = studio.slice(modelAt, advancedAt)
const advanced = studio.slice(advancedAt)

test('GlobalStore Seedream output controls sit in Advanced with the other API channels', () => {
  assert.ok(advancedAt > 0)
  assert.equal(basic.includes("activeProvider === 'globalstore'"), false)
  const seedream = advanced.slice(advanced.indexOf("activeProvider === 'globalstore'"), advanced.indexOf("activeProvider === 'gemini'"))
  assert.match(seedream, /t\('输出比例'\)/)
  assert.match(seedream, /t\('分辨率'\)/)
  assert.match(seedream, /updateGlobalStoreParams\(\{ aspectRatio:/)
  assert.match(seedream, /updateGlobalStoreParams\(\{ resolution:/)
})

test('OpenAI, Gemini, Qwen, and Doubao keep output geometry inside Advanced', () => {
  for (const provider of ['gemini', 'gpt', 'qwen', 'doubao']) {
    assert.equal(basic.includes(`activeProvider === '${provider}'`), false, provider)
  }
  assert.match(advanced, /t\('宽高比 \(aspectRatio\)'\)/)
  assert.match(advanced, /t\('分辨率 \(imageSize\)'\)/)
  assert.match(advanced, /t\('输出尺寸 \(size\)'\)/)
  assert.match(advanced, /gptSizeOptions\.map/)
  assert.match(advanced, /GPT_IMAGE_CUSTOM_VALUE/)
  assert.match(advanced, /geminiAspectOptions\(geminiModel\)\.map/)
  assert.match(advanced, /qwenSizeOptions\.map/)
  assert.match(advanced, /doubaoSizeOptions\.map/)
  assert.equal(basic.includes("t('输出尺寸 (size)')"), false)
  assert.equal(basic.includes("t('宽高比 (aspectRatio)')"), false)
})

test('PixAI keeps its existing main-area ratio and resolution', () => {
  const pixai = basic.slice(basic.indexOf("activeProvider === 'pixai'"), basic.indexOf("t('画风预设')"))
  assert.match(pixai, /t\('输出比例'\)/)
  assert.match(pixai, /t\('分辨率'\)/)
  assert.match(pixai, /t\('生成模式'\)/)
  assert.equal(advanced.includes("activeProvider === 'pixai'"), false)
})
