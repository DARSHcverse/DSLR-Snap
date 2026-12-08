// Types for deps.mjs, so tests can import it.
export interface Dep {
  name: string
  sha256: string
  upstream: string
  file?: string
  patchedSha256?: string
}
export const MIRROR: string
export const DEPS: Record<string, Dep>
export function sources(dep: Dep): string[]
export function patchStyleModel(buf: Buffer): Buffer
