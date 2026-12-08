import { existsSync, readFileSync } from 'node:fs'
import QRCode from 'qrcode'
import sharp from 'sharp'
import { cleanEmail } from '../../shared/guestEmail'
import type { BoothEvent, SessionRecord } from '../../shared/types'
import { thumbPathFor } from '../sessionFiles'
import type { StationDeps } from './RemoteServer'

export interface StationSources {
  activeEvent: () => BoothEvent | undefined
  sessions: (eventId: string) => SessionRecord[]
  session: (id: string) => SessionRecord | undefined
  /** The booth has a plan: photos upload for QR codes and guest emails go out. */
  licensed: () => boolean
  addGuestEmail: (session: SessionRecord, email: string, marketing: boolean) => void
}

/** How many photos the wall shows (newest first). */
const WALL_SIZE = 120
const LARGE_PX = 1600

/**
 * The sharing station's view of the booth: only the running event's finished sessions, never
 * anything older, so a guest can't browse other events' photos.
 */
export function stationDeps(src: StationSources): StationDeps {
  const large = new Map<string, Buffer>() // small cache: guests tend to open the latest few
  const ofRunningEvent = (id: string): SessionRecord | undefined => {
    const ev = src.activeEvent()
    const s = src.session(id)
    return ev && s && s.eventId === ev.id && s.status === 'complete' && s.compositePath ? s : undefined
  }
  return {
    async feed() {
      const ev = src.activeEvent()
      const licensed = src.licensed()
      return {
        eventName: ev?.name ?? null,
        canEmail: !!ev?.emailPhotos && licensed,
        canQr: !!ev?.galleryEnabled && licensed,
        consentText: ev?.consentText ?? '',
        photos: ev
          ? src.sessions(ev.id).filter((s) => s.status === 'complete' && s.compositePath).slice(0, WALL_SIZE).map((s) => ({ id: s.id, at: s.createdAt, qr: !!s.galleryUrl }))
          : []
      }
    },
    async image(id, size) {
      const s = ofRunningEvent(id)
      if (!s?.compositePath) return null
      if (size === 'thumb') {
        const thumb = thumbPathFor(s.compositePath)
        if (existsSync(thumb)) return readFileSync(thumb)
      }
      const cached = large.get(s.id)
      if (cached && size === 'large') return cached
      if (!existsSync(s.compositePath)) return null
      const px = size === 'thumb' ? 480 : LARGE_PX
      const buf = await sharp(s.compositePath).resize(px, px, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer()
      if (size === 'large') {
        large.set(s.id, buf)
        if (large.size > 24) large.delete(large.keys().next().value!)
      }
      return buf
    },
    async qr(id) {
      const s = ofRunningEvent(id)
      return s?.galleryUrl ? QRCode.toBuffer(s.galleryUrl, { margin: 1, width: 480 }) : null
    },
    async email(id, email, marketing) {
      const ev = src.activeEvent()
      const s = ofRunningEvent(id)
      if (!s) throw new Error('That photo is no longer here.')
      if (!ev?.emailPhotos || !src.licensed()) throw new Error("Email isn't available at this event.")
      const clean = cleanEmail(email)
      if (!clean) throw new Error('That email address doesn’t look right.')
      src.addGuestEmail(s, clean, marketing)
    }
  }
}
