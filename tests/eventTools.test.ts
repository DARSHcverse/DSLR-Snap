import { existsSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BoothDatabase } from '../src/main/db/database'
import { todayIso } from '../src/shared/dates'
import { exportEventPhotos } from '../src/main/exportEvent'

const base = { date: '2026-11-14', templateId: 'classic-strip-3', photosPerSession: 3, countdownSeconds: 3, retakesAllowed: 1, printCopies: 2, autoPrint: true, galleryEnabled: true }

describe('duplicateEvent', () => {
  it('copies settings and camera exposure under a new id, dated today', () => {
    const db = new BoothDatabase(':memory:')
    const ev = db.saveEvent({ ...base, name: 'Sarah & Tom', exposure: { iso: '400', aperture: '5.6' } })
    const copy = db.duplicateEvent(ev.id)
    expect(copy.id).not.toBe(ev.id)
    expect(copy).toMatchObject({ name: 'Sarah & Tom (copy)', templateId: 'classic-strip-3', printCopies: 2, exposure: { iso: '400', aperture: '5.6' } })
    expect(copy.date).toBe(todayIso())
    expect(db.listSessions(copy.id)).toEqual([])
  })
})

describe('event timing settings', () => {
  it('defaults sensibly for events saved without them (between-photo countdown = first countdown)', () => {
    const db = new BoothDatabase(':memory:')
    const ev = db.saveEvent({ ...base, name: 'Old style', countdownSeconds: 4 })
    expect(ev).toMatchObject({ shotIntervalSeconds: 4, photoReviewSeconds: 3, doneScreenSeconds: 20, showGallery: true })
  })

  it('stores, clamps and duplicates them', () => {
    const db = new BoothDatabase(':memory:')
    const ev = db.saveEvent({ ...base, name: 'Timed', countdownSeconds: 5, shotIntervalSeconds: 2, photoReviewSeconds: 0, doneScreenSeconds: 999, showGallery: false })
    expect(ev).toMatchObject({ countdownSeconds: 5, shotIntervalSeconds: 2, photoReviewSeconds: 0, doneScreenSeconds: 120, showGallery: false })
    expect(db.duplicateEvent(ev.id)).toMatchObject({ shotIntervalSeconds: 2, photoReviewSeconds: 0, doneScreenSeconds: 120, showGallery: false })
  })
})

describe('eventStats', () => {
  it('counts sessions, prints and uploads for one event only, with the latest error', () => {
    const db = new BoothDatabase(':memory:')
    const ev = db.saveEvent({ ...base, name: 'A' })
    const other = db.saveEvent({ ...base, name: 'B' })
    const s1 = db.createSession(ev.id)
    const s2 = db.createSession(ev.id)
    db.updateSession(s1.id, { status: 'complete' })
    db.updateSession(s2.id, { status: 'complete' })
    db.updateSession(db.createSession(other.id).id, { status: 'complete' })
    db.updateSession(db.createSession(ev.id).id, { status: 'ended' }) // stopped before printing

    const sent = db.insertPrintJob(s1.id, 'k1', '/p1.jpg', '2x6', 2)
    db.transitionPrintJob(sent.id, ['queued'], 'sent')
    const failed = db.insertPrintJob(s2.id, 'k2', '/p2.jpg', '2x6', 1)
    db.transitionPrintJob(failed.id, ['queued'], 'failed', { error: 'Out of paper' })
    db.insertPrintJob(s2.id, 'k3', '/p3.jpg', '2x6', 1) // still queued

    const up = db.enqueueUpload(s1.id, '/c1.jpg')
    db.updateUpload(up.id, { status: 'failed', error: 'Offline' })

    expect(db.eventStats(ev.id)).toMatchObject({
      sessions: 2,
      ended: 1,
      prints: { sent: 2, pending: 1, failed: 1, lastError: 'Out of paper' },
      uploads: { done: 0, pending: 0, failed: 1, lastError: 'Offline' }
    })
    expect(db.eventStats(other.id).sessions).toBe(1)
  })
})

describe('eventStats extras', () => {
  it('counts photos, GIFs and guest emails, and sessions hour by hour (gaps included)', () => {
    const db = new BoothDatabase(':memory:')
    const ev = db.saveEvent({ ...base, name: 'A' })
    const raw = (db as unknown as { db: { prepare(sql: string): { run(...a: unknown[]): void } } }).db
    const at = (h: number, m = 0) => new Date(2026, 11, 12, h, m).toISOString() // local time, like the booth
    const session = (when: string, photos: number, gif = false) => {
      const s = db.createSession(ev.id)
      db.updateSession(s.id, { status: 'complete', photoPaths: Array.from({ length: photos }, (_, i) => `/p${i}.jpg`), ...(gif ? { gifPath: '/g.gif' } : {}) })
      raw.prepare('UPDATE sessions SET created_at = ? WHERE id = ?').run(when, s.id)
      return s
    }
    const s1 = session(at(19, 5), 3, true)
    session(at(19, 40), 3)
    session(at(21, 10), 4, true)
    db.addGuestContact(ev.id, s1.id, 'a@example.com', false)
    db.addGuestContact(ev.id, s1.id, 'b@example.com', true)
    const [first] = db.pendingGuestEmails()
    db.markGuestEmail(first.id, { sent: true })

    const st = db.eventStats(ev.id)
    expect(st).toMatchObject({ photos: 10, gifs: 2, emails: { sent: 1, waiting: 1 } })
    expect(st.hours).toEqual([
      { at: new Date(2026, 11, 12, 19).getTime(), sessions: 2 },
      { at: new Date(2026, 11, 12, 20).getTime(), sessions: 0 },
      { at: new Date(2026, 11, 12, 21).getTime(), sessions: 1 }
    ])
  })

  it('is empty for an event nobody has used yet', () => {
    const db = new BoothDatabase(':memory:')
    const ev = db.saveEvent({ ...base, name: 'New' })
    expect(db.eventStats(ev.id)).toMatchObject({ photos: 0, gifs: 0, emails: { sent: 0, waiting: 0 }, hours: [] })
  })
})

describe('exportEventPhotos', () => {
  it('copies finished designs (and optionally originals) into a folder named after the event, skipping missing files', async () => {
    const src = mkdtempSync(join(tmpdir(), 'src-'))
    const dest = mkdtempSync(join(tmpdir(), 'dest-'))
    const file = (name: string) => (writeFileSync(join(src, name), 'jpg'), join(src, name))
    const db = new BoothDatabase(':memory:')
    const ev = db.saveEvent({ ...base, name: 'Sarah & Tom: Wedding' })
    const s1 = db.createSession(ev.id)
    db.updateSession(s1.id, { status: 'complete', compositePath: file('c1.jpg'), photoPaths: [file('o1.jpg'), file('o2.jpg')] })
    const s2 = db.createSession(ev.id)
    db.updateSession(s2.id, { status: 'complete', compositePath: join(src, 'deleted.jpg'), photoPaths: [] })
    db.createSession(ev.id) // abandoned mid-session: not exported

    const res = await exportEventPhotos(db, ev.id, dest, { originals: true })
    expect(res).toMatchObject({ prints: 1, originals: 2, missing: 1 })
    expect(res.folder).toBe(join(dest, '2026-11-14 Sarah  Tom Wedding'))
    expect(readdirSync(join(res.folder, 'prints'))).toHaveLength(1)
    expect(readdirSync(join(res.folder, 'originals'))).toHaveLength(1) // one folder per session

    const noOriginals = await exportEventPhotos(db, ev.id, mkdtempSync(join(tmpdir(), 'dest-')), { originals: false })
    expect(noOriginals.originals).toBe(0)
    expect(existsSync(join(noOriginals.folder, 'originals'))).toBe(false)
  })
})
