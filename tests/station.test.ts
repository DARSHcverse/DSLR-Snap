import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { stationDeps } from '../src/main/remote/station'
import type { BoothEvent, SessionRecord } from '../src/shared/types'

const dir = mkdtempSync(join(tmpdir(), 'station-'))
const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`

async function setup({ licensed = true, emailPhotos = true } = {}) {
  const file = join(dir, `c${Math.random()}.jpg`)
  await sharp({ create: { width: 1200, height: 1800, channels: 3, background: '#c33' } }).jpeg().toFile(file)
  const ev = { id: 'ev1', name: 'Priya & Tom', emailPhotos, galleryEnabled: true, consentText: '' } as BoothEvent
  const s = (n: number, o: Partial<SessionRecord> = {}): SessionRecord =>
    ({ id: ID(n), eventId: 'ev1', status: 'complete', photoPaths: [], compositePath: file, createdAt: `2026-12-12T20:0${n}:00Z`, ...o }) as SessionRecord
  const sessions = [s(1, { galleryUrl: 'https://dslrsnap.com/g/abc' }), s(2), s(3, { status: 'ended' }), s(4, { eventId: 'old-event' })]
  const added: string[] = []
  const deps = stationDeps({
    activeEvent: () => ev,
    sessions: (id) => sessions.filter((x) => x.eventId === id),
    session: (id) => sessions.find((x) => x.id === id),
    licensed: () => licensed,
    addGuestEmail: (x, email) => void added.push(`${x.id}:${email}`)
  })
  return { deps, added }
}

describe('sharing station data', () => {
  it("lists the running event's finished photos only", async () => {
    const { deps } = await setup()
    const feed = await deps.feed()
    expect(feed).toMatchObject({ eventName: 'Priya & Tom', canEmail: true, canQr: true })
    expect(feed.photos.map((p) => [p.id, p.qr])).toEqual([[ID(1), true], [ID(2), false]])
  })

  it("won't serve pictures or QR codes from another event or an unfinished session", async () => {
    const { deps } = await setup()
    expect(await deps.image(ID(4), 'large')).toBeNull()
    expect(await deps.image(ID(3), 'thumb')).toBeNull()
    expect(await deps.qr(ID(2))).toBeNull() // not uploaded yet
    expect((await deps.qr(ID(1)))?.subarray(1, 4).toString()).toBe('PNG')
    const big = await deps.image(ID(1), 'large')
    expect((await sharp(big!).metadata()).height).toBe(1600)
  })

  it('queues an email only when the event offers it and the booth has a plan', async () => {
    const ok = await setup()
    await ok.deps.email(ID(1), ' Guest@Example.com ', false)
    expect(ok.added).toEqual([`${ID(1)}:guest@example.com`])
    await expect(ok.deps.email(ID(4), 'a@b.com', false)).rejects.toThrow(/no longer here/)
    await expect(ok.deps.email(ID(1), 'nope', false)).rejects.toThrow(/doesn.t look right/)
    const trial = await setup({ licensed: false })
    expect((await trial.deps.feed()).canEmail).toBe(false)
    await expect(trial.deps.email(ID(1), 'a@b.com', false)).rejects.toThrow(/isn't available/)
  })
})
