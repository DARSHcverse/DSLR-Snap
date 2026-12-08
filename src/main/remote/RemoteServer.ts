import { timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { remotePage } from './remotePage'
import { stationPage } from './stationPage'

export interface RemoteStatus {
  eventName: string | null
  /** Labels the Start button ("Start spin" for 360). */
  eventMode: 'photo' | 'video' | '360' | null
  paused: boolean
  camera: { state: string; detail?: string }
  printer: { state: string; detail?: string; waiting: number }
  paper: { remaining: number; capacity: number } | null
  guests: number
  prints: number
  failedJobs: { id: string; at: string; error?: string }[]
  recent: { id: string; at: string }[]
}

export type RemoteAction =
  | { action: 'start' }
  | { action: 'end' }
  | { action: 'pause' }
  | { action: 'resume' }
  | { action: 'retry'; jobId: string }
  | { action: 'reprint'; sessionId: string }

export interface RemoteDeps {
  status: () => Promise<RemoteStatus>
  act: (a: RemoteAction) => Promise<void>
  thumb: (sessionId: string) => Promise<Buffer | null>
}

/** What the sharing station shows: the running event's finished sessions, newest first. */
export interface StationFeed {
  eventName: string | null
  /** Guests can have a photo emailed (the event offers it and the booth can send). */
  canEmail: boolean
  /** Photos upload for QR downloads at this event (each photo's `qr` says whether its link is ready). */
  canQr: boolean
  /** The operator's optional marketing tick-box text; empty = no box. */
  consentText: string
  photos: { id: string; at: string; qr: boolean }[]
}

export interface StationDeps {
  feed: () => Promise<StationFeed>
  /** Only sessions of the running event; null otherwise. */
  image: (sessionId: string, size: 'thumb' | 'large') => Promise<Buffer | null>
  /** PNG QR code for the session's download page, once it has uploaded. */
  qr: (sessionId: string) => Promise<Buffer | null>
  /** Throws with a guest-readable message. */
  email: (sessionId: string, email: string, marketing: boolean) => Promise<void>
}

type Send = (status: number, body: string | Buffer, type?: string) => void

const ID = /^[0-9a-f-]{36}$/i
/** A shared tablet could be used to spam: the station sends at most this many emails a minute. */
const STATION_EMAILS_PER_MINUTE = 20

/**
 * The operator's phone remote: a small page served on the venue network. Every request must carry
 * the secret key from the QR code (in the path), so nobody else on the Wi-Fi can use it.
 */
export class RemoteServer {
  private server?: Server
  private station?: StationDeps
  private stationKey: string | null = null
  private emailTimes: number[] = []

  /** `key` null = operator remote switched off (the server may still run for the sharing station). */
  constructor(private deps: RemoteDeps, private key: string | null) {}

  setKey(key: string | null): void {
    this.key = key
  }

  /**
   * The guests' sharing station (a tablet or second screen): its own key and its own routes under
   * /s/, which can only show and send the running event's photos, never control the booth.
   */
  setStation(deps: StationDeps, key: string | null): void {
    this.station = deps
    this.stationKey = key
  }

  setStationKey(key: string | null): void {
    this.stationKey = key
  }

  get port(): number | undefined {
    return (this.server?.address() as AddressInfo | null)?.port
  }

  async start(port: number, host = '0.0.0.0'): Promise<number> {
    if (this.server) return this.port!
    const server = createServer((req, res) => void this.handle(req, res))
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, host, () => resolve())
    })
    this.server = server
    return this.port!
  }

  async stop(): Promise<void> {
    const s = this.server
    this.server = undefined
    if (s) await new Promise<void>((r) => s.close(() => r()))
  }

  private static matches(given: string, key: string | null): boolean {
    if (!key) return false
    const a = Buffer.from(given)
    const b = Buffer.from(key)
    return a.length === b.length && timingSafeEqual(a, b)
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const send = (status: number, body: string | Buffer, type = 'application/json') => {
      res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' })
      res.end(body)
    }
    try {
      const [, r, key, ...rest] = (req.url ?? '/').split('?')[0].split('/')
      const route = rest.join('/')
      if (r === 's' && key && this.station && RemoteServer.matches(key, this.stationKey)) return await this.handleStation(req, route, this.station, send)
      if (r !== 'r' || !key || !RemoteServer.matches(key, this.key)) return send(404, 'Not found', 'text/plain')

      if (req.method === 'GET' && route === '') return send(200, remotePage(), 'text/html; charset=utf-8')
      if (req.method === 'GET' && route === 'status') return send(200, JSON.stringify(await this.deps.status()))
      if (req.method === 'GET' && route.startsWith('thumb/')) {
        const id = route.slice(6)
        const img = ID.test(id) ? await this.deps.thumb(id) : null
        return img ? send(200, img, 'image/jpeg') : send(404, 'Not found', 'text/plain')
      }
      if (req.method === 'POST' && route === 'action') {
        const action = parseAction(await readBody(req))
        if (!action) return send(400, JSON.stringify({ error: 'Bad action' }))
        await this.deps.act(action)
        return send(200, JSON.stringify({ ok: true }))
      }
      return send(404, 'Not found', 'text/plain')
    } catch (e) {
      return send(500, JSON.stringify({ error: e instanceof Error ? e.message : 'Error' }))
    }
  }

  private async handleStation(req: IncomingMessage, route: string, station: StationDeps, send: Send): Promise<void> {
    if (req.method === 'GET' && route === '') return send(200, stationPage(), 'text/html; charset=utf-8')
    if (req.method === 'GET' && route === 'photos') return send(200, JSON.stringify(await station.feed()))
    const img = /^image\/(thumb|large)\/([0-9a-f-]{36})$/i.exec(route)
    if (req.method === 'GET' && img) {
      const buf = await station.image(img[2], img[1] as 'thumb' | 'large')
      return buf ? send(200, buf, 'image/jpeg') : send(404, 'Not found', 'text/plain')
    }
    const qr = /^qr\/([0-9a-f-]{36})$/i.exec(route)
    if (req.method === 'GET' && qr) {
      const buf = await station.qr(qr[1])
      return buf ? send(200, buf, 'image/png') : send(404, 'Not found', 'text/plain')
    }
    if (req.method === 'POST' && route === 'email') {
      const b = ((await readBody(req)) ?? {}) as Record<string, unknown>
      if (typeof b.sessionId !== 'string' || !ID.test(b.sessionId) || typeof b.email !== 'string' || b.email.length > 254) {
        return send(400, JSON.stringify({ error: "That email address doesn't look right." }))
      }
      const now = Date.now()
      this.emailTimes = this.emailTimes.filter((t) => now - t < 60_000)
      if (this.emailTimes.length >= STATION_EMAILS_PER_MINUTE) return send(429, JSON.stringify({ error: 'Too many emails just now. Try again in a minute.' }))
      try {
        await station.email(b.sessionId, b.email, b.marketing === true)
      } catch (e) {
        return send(400, JSON.stringify({ error: e instanceof Error ? e.message : 'Could not send' }))
      }
      this.emailTimes.push(now)
      return send(200, JSON.stringify({ ok: true }))
    }
    return send(404, 'Not found', 'text/plain')
  }
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  let raw = ''
  for await (const chunk of req) {
    raw += chunk
    if (raw.length > 4096) throw new Error('Too large')
  }
  return JSON.parse(raw || '{}')
}

export function parseAction(b: unknown): RemoteAction | null {
  const o = (b ?? {}) as Record<string, unknown>
  if (o.action === 'start' || o.action === 'end' || o.action === 'pause' || o.action === 'resume') return { action: o.action }
  if (o.action === 'retry' && typeof o.jobId === 'string' && ID.test(o.jobId)) return { action: 'retry', jobId: o.jobId }
  if (o.action === 'reprint' && typeof o.sessionId === 'string' && ID.test(o.sessionId)) return { action: 'reprint', sessionId: o.sessionId }
  return null
}
