import { afterEach, describe, expect, it } from 'vitest'
import { RemoteServer, type StationFeed } from '../src/main/remote/RemoteServer'

const REMOTE = 'r'.repeat(32)
const STATION = 's'.repeat(32)
const SESSION = '6f1c2a4e-8a0b-4c7e-9d3f-1b2c3d4e5f60'
const OTHER = '00000000-0000-4000-8000-000000000000'
const feed: StationFeed = { eventName: 'Priya & Tom', canEmail: true, canQr: true, consentText: 'Send me offers', photos: [{ id: SESSION, at: '2026-12-12T20:00:00Z', qr: true }] }

let server: RemoteServer | undefined
afterEach(async () => server?.stop())

async function start(remoteKey: string | null = REMOTE) {
  const emailed: { id: string; email: string; marketing: boolean }[] = []
  server = new RemoteServer({ status: async () => { throw new Error('no') }, act: async () => undefined, thumb: async () => null }, remoteKey)
  server.setStation(
    {
      feed: async () => feed,
      image: async (id, size) => (id === SESSION ? Buffer.from(size) : null),
      qr: async (id) => (id === SESSION ? Buffer.from('png') : null),
      email: async (id, email, marketing) => {
        if (id !== SESSION) throw new Error('Photo not found')
        emailed.push({ id, email, marketing })
      }
    },
    STATION
  )
  const port = await server.start(0, '127.0.0.1')
  const url = (path: string) => `http://127.0.0.1:${port}${path}`
  const post = (path: string, body: unknown) => fetch(url(path), { method: 'POST', body: JSON.stringify(body) })
  return { url, post, emailed }
}

describe('sharing station', () => {
  it('serves the guest page, the photo list, pictures and QR codes', async () => {
    const { url } = await start()
    const page = await fetch(url(`/s/${STATION}`))
    expect(page.status).toBe(200)
    expect(await page.text()).toContain('<title>Your photos')
    expect(await (await fetch(url(`/s/${STATION}/photos`))).json()).toEqual(feed)
    expect(await (await fetch(url(`/s/${STATION}/image/large/${SESSION}`))).text()).toBe('large')
    expect(await (await fetch(url(`/s/${STATION}/image/thumb/${SESSION}`))).text()).toBe('thumb')
    expect((await fetch(url(`/s/${STATION}/qr/${SESSION}`))).headers.get('content-type')).toBe('image/png')
    expect((await fetch(url(`/s/${STATION}/image/large/${OTHER}`))).status).toBe(404)
    expect((await fetch(url(`/s/${STATION}/image/huge/${SESSION}`))).status).toBe(404)
  })

  it('emails a photo to a guest, and refuses bad addresses', async () => {
    const { post, emailed } = await start()
    expect((await post(`/s/${STATION}/email`, { sessionId: SESSION, email: 'guest@example.com', marketing: true })).status).toBe(200)
    expect(emailed).toEqual([{ id: SESSION, email: 'guest@example.com', marketing: true }])
    expect((await post(`/s/${STATION}/email`, { sessionId: SESSION, email: 'x'.repeat(300) })).status).toBe(400)
    expect((await post(`/s/${STATION}/email`, { sessionId: 'nope', email: 'guest@example.com' })).status).toBe(400)
    const missing = await post(`/s/${STATION}/email`, { sessionId: OTHER, email: 'guest@example.com' })
    expect(missing.status).toBe(400)
    expect(await missing.json()).toEqual({ error: 'Photo not found' })
  })

  it("can't control the booth: the station key doesn't open the operator remote, and the other way round", async () => {
    const { url, post } = await start()
    expect((await fetch(url(`/r/${STATION}/status`))).status).toBe(404)
    expect((await post(`/r/${STATION}/action`, { action: 'end' })).status).toBe(404)
    expect((await fetch(url(`/s/${REMOTE}/photos`))).status).toBe(404)
  })

  it('runs with the operator remote switched off, and stops when the station is switched off', async () => {
    const { url } = await start(null)
    expect((await fetch(url(`/r/${REMOTE}`))).status).toBe(404)
    expect((await fetch(url(`/s/${STATION}/photos`))).status).toBe(200)
    server!.setStationKey(null)
    expect((await fetch(url(`/s/${STATION}/photos`))).status).toBe(404)
  })

  it('limits how many emails the station can send in a minute', async () => {
    const { post } = await start()
    const codes: number[] = []
    for (let i = 0; i < 25; i++) codes.push((await post(`/s/${STATION}/email`, { sessionId: SESSION, email: `g${i}@example.com` })).status)
    expect(codes.filter((c) => c === 200).length).toBe(20)
    expect(codes.at(-1)).toBe(429)
  })
})
