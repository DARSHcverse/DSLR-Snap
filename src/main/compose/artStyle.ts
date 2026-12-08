import { existsSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

/**
 * AI art styles: fast neural style transfer (Johnson et al.), the PyTorch example models from the
 * ONNX Model Zoo (BSD-3-Clause / MIT). Runs on the laptop with ONNX Runtime: offline, no per-photo
 * cost. Downloaded by `npm run fetch-models`, which also makes the input size flexible.
 */
export type ArtStyle = 'popart' | 'stainedglass'

export const STYLE_MODELS: Record<ArtStyle, string> = { popart: 'style-candy.onnx', stainedglass: 'style-mosaic.onnx' }

/** Longest side the model sees: enough detail for a print slot, about a second per photo on a laptop. */
export const MAX_EDGE = 900
/** A little of the original photo shows through, so faces stay recognisable. */
const KEEP_ORIGINAL = 0.12

type Session = { run(feeds: Record<string, unknown>): Promise<Record<string, { data: Float32Array; dims: readonly number[] }>> }
type Ort = { session: Session; Tensor: new (type: 'float32', data: Float32Array, dims: number[]) => unknown }

/** Model input size: fits in MAX_EDGE, both sides a multiple of 4 (the network halves twice). */
export function styleInputSize(w: number, h: number, maxEdge = MAX_EDGE): { w: number; h: number } {
  const scale = Math.min(1, maxEdge / Math.max(w, h))
  const round = (v: number) => Math.max(4, Math.round((v * scale) / 4) * 4)
  return { w: round(w), h: round(h) }
}

export class ArtStyler {
  private sessions = new Map<ArtStyle, Promise<Ort>>()

  constructor(readonly modelDir: string) {}

  available(style: ArtStyle): boolean {
    return existsSync(join(this.modelDir, STYLE_MODELS[style]))
  }

  private load(style: ArtStyle): Promise<Ort> {
    let s = this.sessions.get(style)
    if (!s) {
      s = (async () => {
        const ort = await import('onnxruntime-node')
        const session = (await ort.InferenceSession.create(join(this.modelDir, STYLE_MODELS[style]), { logSeverityLevel: 3 })) as unknown as Session
        return { session, Tensor: ort.Tensor as never }
      })()
      this.sessions.set(style, s)
    }
    return s
  }

  /** Paints the photo in the style, at the photo's own size. JPEG in, JPEG out. */
  async stylize(image: Buffer, style: ArtStyle): Promise<Buffer> {
    const meta = await sharp(image).metadata()
    const width = meta.width!
    const height = meta.height!
    const size = styleInputSize(width, height)
    const rgb = await sharp(image).removeAlpha().resize(size.w, size.h, { fit: 'fill' }).raw().toBuffer()
    const plane = size.w * size.h
    const input = new Float32Array(3 * plane) // CHW, 0–255, as the models were trained
    for (let i = 0; i < plane; i++) for (let c = 0; c < 3; c++) input[c * plane + i] = rgb[i * 3 + c]
    const { session, Tensor } = await this.load(style)
    const out = Object.values(await session.run({ input1: new Tensor('float32', input, [1, 3, size.h, size.w]) }))[0]
    const [, , oh, ow] = out.dims
    if (oh !== size.h || ow !== size.w) throw new Error(`style model returned ${ow}×${oh}, expected ${size.w}×${size.h}`)
    const px = Buffer.alloc(plane * 3)
    for (let i = 0; i < plane; i++) {
      for (let c = 0; c < 3; c++) {
        const v = out.data[c * plane + i] * (1 - KEEP_ORIGINAL) + rgb[i * 3 + c] * KEEP_ORIGINAL
        px[i * 3 + c] = v < 0 ? 0 : v > 255 ? 255 : v
      }
    }
    return sharp(px, { raw: { width: size.w, height: size.h, channels: 3 } })
      .resize(width, height, { fit: 'fill', kernel: 'lanczos3' })
      .jpeg({ quality: 95 })
      .toBuffer()
  }
}

let styler: ArtStyler | undefined

/** Set once at start-up (main) or by tests: the folder holding the style models. */
export function setArtStyleDir(dir: string): ArtStyler {
  styler = new ArtStyler(dir)
  return styler
}

export function artStyler(): ArtStyler | undefined {
  return styler
}
