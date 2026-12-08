// The files the app ships but git doesn't hold. Each has a pinned checksum, our own copy on
// downloads.dslrsnap.com (Cloudflare R2, kept by scripts/mirror-deps.mjs) and the original source.
export const MIRROR = 'https://downloads.dslrsnap.com/deps'

export const DEPS = {
  // MODNet portrait matting (Apache-2.0). The upstream URL points at "main", so it can change.
  modnet: {
    name: 'modnet.onnx',
    sha256: '07c308cf0fc7e6e8b2065a12ed7fc07e1de8febb7dc7839d7b7f15dd66584df9',
    upstream: 'https://huggingface.co/Xenova/modnet/resolve/main/onnx/model.onnx'
  },
  // AI art styles: fast neural style transfer from the ONNX Model Zoo (PyTorch example models,
  // BSD-3-Clause / MIT). Saved as fixed 224×224; fetch-models makes the size flexible (patchStyleModel)
  // and checks the result against `patchedSha256`.
  styleCandy: {
    name: 'candy-9.onnx',
    file: 'style-candy.onnx',
    sha256: '9d11a3529d1e547da6ae07201d93484dbab2ec0a3614535752c8f40f0fe2968a',
    patchedSha256: '3153ce26f2ee0a55464cd0e1e1fbbd46c33df5b41afe509a6d77be6211f369eb',
    upstream: 'https://huggingface.co/onnxmodelzoo/candy-9/resolve/main/candy-9.onnx'
  },
  styleMosaic: {
    name: 'mosaic-9.onnx',
    file: 'style-mosaic.onnx',
    sha256: 'fa646dedade881243f8d5a2ceb7de2b93675b21fc24f7482894ac4851a9a0a47',
    patchedSha256: '8fc21543c853510cf58bb3b7f8c3e459fce3f55f9bbb52e010d9c9f7643a2db4',
    upstream: 'https://huggingface.co/onnxmodelzoo/mosaic-9/resolve/main/mosaic-9.onnx'
  },
  // ffmpeg for Windows, BtbN's LGPL shared build (uses Windows' own H.264 encoder). BtbN deletes old
  // autobuilds, so our mirror is the copy that lasts. LGPL: the zip includes the licence; the source
  // for this exact build is FFmpeg n8.1.3-24-g92611900bb (github.com/FFmpeg/FFmpeg).
  ffmpeg: {
    name: 'ffmpeg-n8.1.3-24-g92611900bb-win64-lgpl-shared-8.1.zip',
    sha256: '96afe9bee66012f4cbc336a473f0b595060d73bdc5efe4331d55101500d0a93e',
    upstream: 'https://github.com/BtbN/FFmpeg-Builds/releases/download/autobuild-2026-10-26-14-25/ffmpeg-n8.1.3-24-g92611900bb-win64-lgpl-shared-8.1.zip'
  }
}

/** Our copy first, then the original. */
export const sources = (dep) => [`${MIRROR}/${dep.name}`, dep.upstream]

/**
 * The style models declare a fixed 224×224 input and output, but the network itself works at any
 * size. In the file each of those four sizes is `dim { dim_value: 224 }` (0A 03 08 E0 01); this swaps
 * them for `dim { dim_param: "h" | "w" }` (0A 03 12 01 68|77), which is the same length, so nothing
 * else in the file moves. Refuses a file that doesn't have exactly those four.
 */
export function patchStyleModel(buf) {
  const fixed = Buffer.from([0x0a, 0x03, 0x08, 0xe0, 0x01])
  const hits = []
  for (let at = buf.indexOf(fixed); at !== -1; at = buf.indexOf(fixed, at + fixed.length)) hits.push(at)
  if (hits.length !== 4) throw new Error(`expected 4 fixed sizes in the style model, found ${hits.length}`)
  const out = Buffer.from(buf)
  hits.forEach((at, i) => Buffer.from([0x0a, 0x03, 0x12, 0x01, i % 2 ? 0x77 : 0x68]).copy(out, at))
  return out
}
