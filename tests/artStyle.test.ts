import { existsSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { patchStyleModel } from '../scripts/deps.mjs'
import { ArtStyler, setArtStyleDir, styleInputSize } from '../src/main/compose/artStyle'
import { applyLook } from '../src/main/compose/looks'

const DIR = join(__dirname, '..', 'resources', 'models')

describe('patchStyleModel', () => {
  const fixed = [0x0a, 0x03, 0x08, 0xe0, 0x01]
  it('swaps the four fixed 224 sizes for named ones without moving any other byte', () => {
    const buf = Buffer.from([9, ...fixed, ...fixed, 7, 7, ...fixed, ...fixed, 9])
    const out = patchStyleModel(buf)
    expect(out.length).toBe(buf.length)
    expect([...out]).toEqual([9, 0x0a, 0x03, 0x12, 0x01, 0x68, 0x0a, 0x03, 0x12, 0x01, 0x77, 7, 7, 0x0a, 0x03, 0x12, 0x01, 0x68, 0x0a, 0x03, 0x12, 0x01, 0x77, 9])
    expect([...buf].slice(1, 6)).toEqual(fixed) // the original is left alone
  })
  it('refuses a model with a different layout', () => {
    expect(() => patchStyleModel(Buffer.from([...fixed, ...fixed, ...fixed]))).toThrow(/found 3/)
  })
})

describe('styleInputSize', () => {
  it('fits the long side in 900 px, keeps the shape, and uses multiples of 4', () => {
    expect(styleInputSize(1200, 1800)).toEqual({ w: 600, h: 900 })
    expect(styleInputSize(601, 403)).toEqual({ w: 600, h: 404 })
    expect(styleInputSize(5000, 10)).toEqual({ w: 900, h: 4 })
  })
})

describe('AI looks without their model', () => {
  it('leave the photo as it is', async () => {
    setArtStyleDir('/nonexistent')
    const photo = await sharp({ create: { width: 40, height: 60, channels: 3, background: '#4a8' } }).jpeg().toBuffer()
    expect(await applyLook(photo, 'popart')).toBe(photo)
  })
})

describe.skipIf(!existsSync(join(DIR, 'style-candy.onnx')))('AI art styles (npm run fetch-models)', () => {
  it('paints a photo at its own size, visibly changed', async () => {
    const photo = await sharp(join(__dirname, '..', 'website', 'public', 'photos', 'couple-heart-glasses.webp')).resize(560, 380, { fit: 'cover' }).jpeg().toBuffer()
    const styler = new ArtStyler(DIR)
    for (const style of ['popart', 'stainedglass'] as const) {
      expect(styler.available(style)).toBe(true)
      const out = await styler.stylize(photo, style)
      const meta = await sharp(out).metadata()
      expect([meta.width, meta.height, meta.format]).toEqual([560, 380, 'jpeg'])
      const a = await sharp(photo).raw().toBuffer()
      const b = await sharp(out).raw().toBuffer()
      let diff = 0
      for (let i = 0; i < a.length; i++) diff += Math.abs(a[i] - b[i])
      expect(diff / a.length).toBeGreaterThan(20) // mean change per channel, out of 255
    }
  })

  it('is used by the event look', async () => {
    setArtStyleDir(DIR)
    const photo = await sharp({ create: { width: 200, height: 300, channels: 3, background: '#d55' } }).jpeg().toBuffer()
    expect(await applyLook(photo, 'stainedglass')).not.toBe(photo)
  })
})
