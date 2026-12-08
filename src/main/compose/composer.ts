import QRCode from 'qrcode'
import sharp, { type OverlayOptions } from 'sharp'
import { canvasSize, fillTokens, SHEET } from '../../shared/layout'
import type { Look, Template, TextItem } from '../../shared/types'
import { applyLook } from './looks'
import { aiOntoBackground, type KeyColour, keyOntoBackground } from './chromaKey'
import { portraitMatter } from './aiModel'

export interface ComposeInput {
  template: Template
  photoPaths: string[]
  eventName: string
  date?: Date
  /** Stamped across the bottom of the design while the booth is unlicensed (trial). */
  watermark?: string
  /** Green/blue screen: replace the backdrop in each photo with this image. */
  /** 'ai' cuts people out with the on-device model instead of a green/blue key. */
  background?: { path: string; key: KeyColour | 'ai' }
  /** Filter for the photos (not the template artwork). */
  look?: Look
  skinSmoothing?: number
  /** The guest's download link, printed as a QR code in the template's QR square (if it has one). */
  qrUrl?: string
}

export interface ComposeOutput {
  /** The design as guests see it (single strip, or the 4x6 in its own orientation). Used for gallery/QR. */
  composite: Buffer
  /** What goes to the printer: always a portrait 4x6 sheet. 2x6 strips are duplicated side by side. */
  printSheet: Buffer
}

function escapeXml(s: string): string {
  return s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!)
}

function textSvg(items: TextItem[], w: number, h: number, vars: { event: string; date: Date }): Buffer {
  const nodes = items
    .map((t) => {
      const family = escapeXml(t.fontFamily ?? 'Helvetica, Arial, sans-serif')
      return `<text x="${t.x}" y="${t.y}" font-size="${t.size}" fill="${escapeXml(t.color)}" font-family="${family}" font-weight="${t.weight ?? 'normal'}" text-anchor="${t.align ?? 'start'}">${escapeXml(fillTokens(t.text, vars))}</text>`
    })
    .join('')
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${nodes}</svg>`)
}

/**
 * The trial mark, in two parts. A readable band near the bottom says where to buy; faint diagonal
 * text repeated across the whole picture means no crop or retouch gets rid of it, while guests'
 * faces stay easy to see on screen.
 */
export function watermarkSvg(text: string, w: number, h: number): Buffer {
  const short = Math.min(w, h)
  const size = Math.round(Math.max(18, w * 0.045))
  const bandH = Math.round(size * 1.9)
  const y = h - Math.round(h * 0.06) - bandH
  const tile = Math.round(Math.max(18, short * 0.055))
  const stepX = Math.round(tile * 13)
  const stepY = Math.round(tile * 4.2)
  const diagonal = Math.ceil(Math.hypot(w, h))
  const marks: string[] = []
  // Rows from beyond the corners, so the rotated pattern still covers every edge.
  for (let row = 0, ty = -diagonal; ty < diagonal; ty += stepY, row++) {
    for (let tx = -diagonal + (row % 2) * (stepX / 2); tx < diagonal; tx += stepX) marks.push(`<tspan x="${Math.round(tx)}" y="${Math.round(ty)}">DSLR SNAP TRIAL</tspan>`)
  }
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
      `<g transform="translate(${w / 2} ${h / 2}) rotate(-30)">` +
      `<text font-family="Helvetica, Arial, sans-serif" font-weight="bold" font-size="${tile}" letter-spacing="${Math.round(tile * 0.15)}" fill="#fff" fill-opacity="0.22" stroke="#000" stroke-opacity="0.18" stroke-width="${Math.max(1, Math.round(tile / 18))}">${marks.join('')}</text>` +
      `</g>` +
      `<rect x="0" y="${y}" width="${w}" height="${bandH}" fill="#000" fill-opacity="0.55"/>` +
      `<text x="${w / 2}" y="${y + bandH / 2}" dominant-baseline="central" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-weight="bold" font-size="${size}" fill="#fff" fill-opacity="0.95">${escapeXml(text)}</text>` +
      `</svg>`
  )
}

/** Lays the trial mark over one image (a GIF or boomerang frame). */
export async function watermarkFrame(frame: Buffer, text: string): Promise<Buffer> {
  const { width = 0, height = 0 } = await sharp(frame).metadata()
  return sharp(frame).composite([{ input: watermarkSvg(text, width, height), left: 0, top: 0 }]).png().toBuffer()
}

/**
 * Renders photos into a template. Photos are centre-cropped to fill each slot ("cover"),
 * which is what guests expect from a booth print. EXIF rotation is applied first.
 */
/** The trial band alone on a transparent frame, to lay over videos. */
export function watermarkOverlay(text: string, w = 1920, h = 1080): Promise<Buffer> {
  return sharp({ create: { width: w, height: h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: watermarkSvg(text, w, h), left: 0, top: 0 }])
    .png()
    .toBuffer()
}

export async function compose(input: ComposeInput): Promise<ComposeOutput> {
  const { template, photoPaths } = input
  if (photoPaths.length < template.slots.length) {
    throw new Error(`Template "${template.name}" needs ${template.slots.length} photos, got ${photoPaths.length}.`)
  }
  const size = canvasSize(template.format, template.orientation)
  const vars = { event: input.eventName, date: input.date ?? new Date() }

  const layers: OverlayOptions[] = []
  if (template.backgroundPath) {
    const background = await sharp(template.backgroundPath).resize(size.w, size.h, { fit: 'fill' }).png().toBuffer()
    layers.push({ input: background, left: 0, top: 0 })
  }
  for (let i = 0; i < template.slots.length; i++) {
    const s = template.slots[i]
    const sw = Math.round(s.w)
    const sh = Math.round(s.h)
    let photo: Buffer
    if (input.background) {
      // Swap the backdrop on the whole frame first (as the live view shows it), then crop to the slot
      // like any photo, so the client's logo sits where guests saw it.
      const frame = await sharp(photoPaths[i]).rotate().resize(sw, sh, { fit: 'outside' }).toBuffer()
      const { key, path } = input.background
      const matter = key === 'ai' ? portraitMatter() : undefined
      if (key === 'ai' && !matter) throw new Error('AI backgrounds need the AI model. Reinstall DSLR Snap or switch the event to green screen.')
      const keyed = key === 'ai' ? await aiOntoBackground(frame, path, matter!) : await keyOntoBackground(frame, path, key)
      photo = await sharp(keyed).resize(sw, sh, { fit: 'cover', position: 'centre' }).toBuffer()
    } else {
      photo = await sharp(photoPaths[i]).rotate().resize(sw, sh, { fit: 'cover', position: 'centre' }).toBuffer()
    }
    if (input.look && input.look !== 'colour') photo = await applyLook(photo, input.look, { skinSmoothing: input.skinSmoothing })
    layers.push({ input: photo, left: Math.round(s.x), top: Math.round(s.y) })
  }
  if (template.overlayPath) {
    const overlay = await sharp(template.overlayPath).resize(size.w, size.h, { fit: 'fill' }).png().toBuffer()
    layers.push({ input: overlay, left: 0, top: 0 })
  }
  if (template.logo) {
    const l = template.logo
    const logo = await sharp(l.path).resize(Math.round(l.w), Math.round(l.h), { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()
    layers.push({ input: logo, left: Math.round(l.x), top: Math.round(l.y) })
  }
  if (template.texts.length) layers.push({ input: textSvg(template.texts, size.w, size.h, vars), left: 0, top: 0 })
  if (template.qr && input.qrUrl) {
    const q = template.qr
    const side = Math.round(Math.min(q.w, q.h))
    // White quiet zone included: it scans on any design, dark or busy.
    const qr = await QRCode.toBuffer(input.qrUrl, { type: 'png', width: side, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } })
    layers.push({ input: await sharp(qr).resize(side, side).png().toBuffer(), left: Math.round(q.x), top: Math.round(q.y) })
  }
  if (input.watermark) layers.push({ input: watermarkSvg(input.watermark, size.w, size.h), left: 0, top: 0 })

  const composite = await sharp({ create: { width: size.w, height: size.h, channels: 3, background: template.background } })
    .composite(layers)
    .jpeg({ quality: 95, chromaSubsampling: '4:4:4' })
    .withMetadata({ density: 300 })
    .toBuffer()

  let printSheet: Buffer
  if (template.format === '2x6') {
    printSheet = await sharp({ create: { width: SHEET.w, height: SHEET.h, channels: 3, background: template.background } })
      .composite([
        { input: composite, left: 0, top: 0 },
        { input: composite, left: SHEET.w / 2, top: 0 }
      ])
      .jpeg({ quality: 95, chromaSubsampling: '4:4:4' })
      .withMetadata({ density: 300 })
      .toBuffer()
  } else if (template.orientation === 'landscape') {
    // Always hand the driver a portrait sheet so we never depend on driver orientation settings.
    printSheet = await sharp(composite).rotate(90).jpeg({ quality: 95, chromaSubsampling: '4:4:4' }).withMetadata({ density: 300 }).toBuffer()
  } else {
    printSheet = composite
  }

  return { composite, printSheet }
}

export async function previewDataUrl(input: Buffer | string, width = 480): Promise<string> {
  const buf = await sharp(input).rotate().resize({ width, withoutEnlargement: true }).jpeg({ quality: 75 }).toBuffer()
  return `data:image/jpeg;base64,${buf.toString('base64')}`
}
