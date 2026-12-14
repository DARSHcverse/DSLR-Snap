import { app, BrowserWindow, dialog, ipcMain, Menu, powerSaveBlocker, safeStorage, screen, shell } from 'electron'
import { execFile } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { appendFile, copyFile, mkdir, readdir, readFile, rm, statfs, writeFile } from 'node:fs/promises'
import { hostname, networkInterfaces } from 'node:os'
import { basename, dirname, extname, join, resolve } from 'node:path'
import QRCode from 'qrcode'
import sharp from 'sharp'
import type { DeviceSnapshot, PreviewLook } from '../shared/api'
import { flashSafe } from '../shared/exposure'
import { canvasSize, SHEET, validateTemplate } from '../shared/layout'
import { copyName, sanitizeTemplate } from '../shared/templateEdit'
import type { DeviceSettings, ExposureKey, ExposureSettings, PrintFormat, SavedPreset, Template, TemplateImportDraft, TemplateImportOptions, TestShot } from '../shared/types'
import { BoothService } from './BoothService'
import { exportEventPhotos } from './exportEvent'
import { isBlockedWhileLocked, shouldLock } from './kiosk'
import { resolveCameraDriver, resolvePrinterDriver } from './detectDevices'
import { PinLock } from './security/PinLock'
import { type RemoteAction, RemoteServer, type RemoteStatus } from './remote/RemoteServer'
import { thumbPathFor } from './sessionFiles'
import { stationDeps } from './remote/station'
import { analyzeShot } from './camera/analyzeShot'
import { applyExposure, readExposure, withFlashSafeShutters } from './camera/applyExposure'
import type { CameraAdapter } from './camera/CameraAdapter'
import { BridgeCamera, CanonBridgeCamera } from './camera/CanonBridgeCamera'
import { AnyCamera } from './camera/AnyCamera'
import { NIKON_CODEC } from './camera/nikonCodec'
import { MockCamera } from './camera/MockCamera'
import { type CloudGallery, galleryFromEnv } from './cloud/CloudGallery'
import { HostedGallery } from './cloud/HostedGallery'
import { compose, previewDataUrl } from './compose/composer'
import { createSampleShots } from './compose/sampleShots'
import { setPortraitModel } from './compose/aiModel'
import { setArtStyleDir } from './compose/artStyle'
import { encoderArgs, Ffmpeg, locateFfmpeg } from './video/ffmpeg'
import { FakeGoPro } from './gopro/FakeGoPro'
import { findWiredGoPro, GoPro } from './gopro/GoPro'
import { aiOntoBackground } from './compose/chromaKey'
import { defaultSlots, detectSlots, guessLayout, type Layout, normalizeArtwork, suggestFit } from './compose/templateImport'
import { ASSET_ID, BACKGROUND_ID, BoothDatabase } from './db/database'
import { PresetSync } from './licence/presetSync'
import { fromScreen } from './deviceSettings'
import { SetupTransfer } from './licence/setupTransfer'
import { GuestMailer } from './guestMailer'
import { cleanEmail, csvForContacts } from '../shared/guestEmail'
import { paperAlertDue } from '../shared/paper'
import { CAMERA_LOST_AFTER_MS, OutageWatch, PRINTER_ALERT_EVERY_MS, Throttle } from '../shared/alerts'
import { packageState } from '../shared/printLimit'
import { BUILT_IN_TEMPLATES } from '../shared/templates'
import { AccountService } from './licence/AccountService'
import { machineHash } from './licence/machineId'
import { MockPrinter } from './printer/MockPrinter'
import type { PrinterAdapter } from './printer/PrinterAdapter'
import { WindowsPrinter } from './printer/WindowsPrinter'
import { preferencesTarget, printerPreferencesCommand } from './printer/printerPreferences'
import { setupStripQueue } from './printer/stripQueue'
import { PrintQueue } from './queue/PrintQueue'
import { Updates } from './updates'
import { installBlocker } from '../shared/updates'
import { UploadQueue } from './queue/UploadQueue'

if (!app.requestSingleInstanceLock()) app.quit()

// dslrsnap:// links bring the browser sign-in back to the app. In development Electron runs our
// script, so Windows has to be told to pass it along.
const PROTOCOL = 'dslrsnap'
if (process.defaultApp && process.argv[1]) app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [resolve(process.argv[1])])
else app.setAsDefaultProtocolClient(PROTOCOL)
const ACCOUNT_URL = (import.meta.env.MAIN_VITE_ACCOUNT_URL || 'https://dslrsnap.com').replace(/\/$/, '')
const deepLinkIn = (argv: string[]) => argv.find((a) => a.startsWith(`${PROTOCOL}://`))
let pendingDeepLink = deepLinkIn(process.argv) // Windows cold start: the link arrives as an argument

// Don't let libvips keep input files open between operations: if a file is rewritten at the same path
// (test print, re-imported artwork), a cached reader would hit the shorter file and crash with SIGBUS.
sharp.cache({ files: 0 })

const userData = app.getPath('userData')
const dataDir = join(app.getPath('documents'), 'DSLR Snap')
/** The operator's photos folder: chosen at first setup (Home), default Documents/DSLR Snap. */
// DSLR_SNAP_PHOTOS_ROOT (development only) keeps test runs out of the real photos folder.
const photosRoot = () => (!app.isPackaged && process.env.DSLR_SNAP_PHOTOS_ROOT) || db.getSetting('photosRoot') || dataDir
const logFile = join(userData, 'logs', 'booth.log')

async function log(level: 'info' | 'warn' | 'error', msg: string): Promise<void> {
  const line = `${new Date().toISOString()} [${level}] ${msg}\n`
  if (level === 'error') console.error(line.trim())
  await mkdir(join(userData, 'logs'), { recursive: true }).catch(() => undefined)
  await appendFile(logFile, line).catch(() => undefined)
}
process.on('uncaughtException', (e) => void log('error', `uncaught: ${e.stack ?? e}`))
process.on('unhandledRejection', (e) => void log('error', `unhandled rejection: ${e instanceof Error ? e.stack : e}`))

/** Minimal .env reader: operator config lives next to the database, never inside the installer. */
function loadEnv(file: string): void {
  if (!existsSync(file)) return
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}

let win: BrowserWindow | null = null
let db: BoothDatabase
let camera: CameraAdapter
let printer: PrinterAdapter
let printQueue: PrintQueue
let uploadQueue: UploadQueue
let service: BoothService
let pinLock: PinLock
let account: AccountService
let presetSync: PresetSync
let setupTransfer: SetupTransfer
let guestMailer: GuestMailer
let updates: Updates | undefined
let gallery: CloudGallery
loadEnv(join(userData, '.env'))
loadEnv(join(process.cwd(), '.env')) // dev convenience

function bridgePath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'canon-bridge', 'CanonBridge.exe')
    : join(app.getAppPath(), 'native', 'CanonBridge', 'publish', 'CanonBridge.exe')
}

/** The Nikon bridge (native/NikonBridge), built like the Canon one; optional. */
function nikonBridgePath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'nikon-bridge', 'NikonBridge.exe')
    : join(app.getAppPath(), 'native', 'NikonBridge', 'publish', 'NikonBridge.exe')
}

function makeCamera(s: DeviceSettings): CameraAdapter {
  const driver = resolveCameraDriver(s.cameraDriver, {
    platform: process.platform,
    canonInstalled: existsSync(bridgePath()),
    nikonInstalled: existsSync(nikonBridgePath())
  })
  const canon = () => new CanonBridgeCamera(bridgePath())
  const nikon = () => new BridgeCamera(nikonBridgePath(), [], undefined, NIKON_CODEC)
  const cam: CameraAdapter =
    driver === 'any' ? new AnyCamera([canon(), nikon()]) : driver === 'canon-edsdk' ? canon() : driver === 'nikon' ? nikon() : new MockCamera()
  cam.on('status', () => void broadcastDevices())
  cam.on('log', (m: string) => void log('info', `camera: ${m.trim()}`))
  cam.on('exposure', () => win?.webContents.send('booth:exposure'))
  return cam
}

function makePrinter(s: DeviceSettings): PrinterAdapter {
  return resolvePrinterDriver(s.printerDriver, process.platform) === 'windows-driver' ? new WindowsPrinter(() => db.getDeviceSettings()) : new MockPrinter(join(dataDir, 'mock-prints'))
}

async function connectCamera(): Promise<void> {
  try {
    await camera.connect()
    await log('info', `camera connected: ${camera.getStatus().model}`)
  } catch (e) {
    await log('warn', `camera connect failed: ${e instanceof Error ? e.message : e}`)
    return
  }
  await applyEventExposure()
}

/** Puts the active event's saved exposure back on the camera (after a reconnect or switching events). */
async function applyEventExposure(): Promise<void> {
  const id = db.getActiveEventId()
  const wanted = id ? db.getEvent(id)?.exposure : undefined
  if (!wanted || camera.getStatus().state !== 'ready') return
  try {
    const { skipped } = await applyExposure(camera, wanted)
    if (skipped.length) await log('warn', `camera exposure not applied for ${skipped.join(', ')} (mode dial not on M?)`)
    win?.webContents.send('booth:exposure')
  } catch (e) {
    await log('warn', `camera exposure: ${e instanceof Error ? e.message : e}`)
  }
}

/** Remembers the camera's exposure on an event (default: the active one), so it is re-applied next time. */
function rememberExposure(current: ExposureSettings, eventId = db.getActiveEventId()): void {
  if (eventId && db.getEvent(eventId)) db.saveEventExposure(eventId, current)
}

/** Phone alerts are on (a device setting) and the booth is signed in, so the website can email the account. */
const alertsOn = () => db.getDeviceSettings().phoneAlerts !== false && !!account?.state().signedIn
const activeEventName = () => {
  const id = db.getActiveEventId()
  return id ? db.getEvent(id)?.name : undefined
}

/** A problem worth a phone notification; failures are only logged (alerts must never get in the way). */
function sendAlert(kind: 'printer_error' | 'camera_lost' | 'print_limit', extra: Record<string, unknown> = {}): void {
  if (!alertsOn()) return
  account.call('/api/app/notify', { kind, event: activeEventName(), ...extra }).catch((e) => void log('warn', `${kind} alert: ${e instanceof Error ? e.message : e}`))
}

const printerAlerts = new Throttle(PRINTER_ALERT_EVERY_MS)
const packageAlerted = new Set<string>()
const cameraWatch = new OutageWatch(CAMERA_LOST_AFTER_MS)
/** Camera gone for a minute while guests are using the booth (not while it sits in the admin). */
function watchCamera(): void {
  if (!boothShowing || !db.getActiveEventId()) return cameraWatch.reset()
  const s = camera.getStatus().state
  if (cameraWatch.update(s === 'ready' || s === 'busy', Date.now())) sendAlert('camera_lost', { message: camera.getStatus().message })
}

/**
 * Low paper: emails the operator (through the website) at 50 and 15 prints left, once per roll.
 * Not marked as sent until the website has it, so an offline booth warns once it's back online.
 */
let paperAlertBusy = false
async function checkPaperAlert(): Promise<void> {
  const paper = db.getPaper()
  if (!paper || paperAlertBusy || !alertsOn()) return
  const saved = JSON.parse(db.getSetting('paperAlerts') ?? '{}') as { roll?: string; sent?: number[] }
  const sent = saved.roll === paper.loadedAt ? (saved.sent ?? []) : []
  const due = paperAlertDue(paper, sent)
  if (!due) return
  paperAlertBusy = true
  try {
    const active = db.getActiveEventId()
    const res = await account.call('/api/app/notify', {
      kind: 'paper_low', remaining: paper.remaining, capacity: paper.capacity, threshold: due.threshold, roll: paper.loadedAt,
      event: active ? db.getEvent(active)?.name : undefined
    })
    if (res) db.setSetting('paperAlerts', JSON.stringify({ roll: paper.loadedAt, sent: [...sent, ...due.covers] }))
  } catch (e) {
    void log('warn', `paper alert: ${e instanceof Error ? e.message : e}`)
  } finally {
    paperAlertBusy = false
  }
}

const TEST_SHOTS_KEPT = 12

/**
 * Photos for template previews and test prints: the operator's newest camera test shots (real
 * faces, their lighting) when there are any, otherwise the built-in samples.
 */
async function previewShots(n: number): Promise<string[]> {
  const dir = join(userData, 'testshots')
  const files = (await readdir(dir).catch(() => [] as string[])).filter((f) => /\.jpe?g$/i.test(f)).sort().reverse()
  if (!files.length) return sampleShots(n)
  const shots = Array.from({ length: n }, (_, i) => join(dir, files[i % files.length]))
  // A test shot pruned between listing and composing would fail the preview; use the samples then.
  return shots.every((p) => existsSync(p)) ? shots : sampleShots(n)
}

async function testShot(): Promise<TestShot> {
  const settings = (await camera.getExposure().catch(() => null))?.current ?? {}
  const dir = join(userData, 'testshots')
  const path = await camera.capture(dir)
  // Test shots are throwaway; keep the folder small.
  const old = (await readdir(dir)).sort().reverse().slice(TEST_SHOTS_KEPT)
  await Promise.all(old.map((f) => rm(join(dir, f), { force: true })))
  return { path, preview: await previewDataUrl(path, 1600), settings, ...(await analyzeShot(path)), takenAt: new Date().toISOString() }
}

async function devices(): Promise<DeviceSnapshot> {
  const p = await printer.getStatus().catch((e) => ({ driver: printer.driver, state: 'error' as const, message: String(e) }))
  return {
    camera: camera.getStatus(),
    printer: { ...p, queueLength: printQueue.pendingCount() },
    uploads: { enabled: gallery?.enabled ?? false, ...db.uploadStats() },
    paper: db.getPaper(),
    gopro: gopro.getStatus()
  }
}

let shuttingDown = false
let devicesTimer: NodeJS.Timeout | undefined

async function broadcastDevices(): Promise<void> {
  // The camera emits a last status change while disconnecting on quit; the database is closed by then.
  if (shuttingDown || !win || win.isDestroyed()) return
  try {
    const snapshot = await devices()
    if (!shuttingDown && !win.isDestroyed()) win.webContents.send('booth:devices', snapshot)
  } catch (e) {
    // devices() awaits the printer before reading the database; quitting may close it in between.
    if (!shuttingDown) throw e
  }
}

function handle(name: string, fn: (...args: any[]) => unknown): void {
  ipcMain.handle(`booth:${name}`, async (_e, ...args) => {
    try {
      return await fn(...args)
    } catch (e) {
      await log('error', `${name}: ${e instanceof Error ? e.stack : e}`)
      throw e
    }
  })
}

const sampleShots = createSampleShots(join(userData, 'template-previews'))
const sampleShotsBackdrop = {
  green: createSampleShots(join(userData, 'template-previews-green'), 'green'),
  blue: createSampleShots(join(userData, 'template-previews-blue'), 'blue'),
  ai: sampleShots
}

// Video encoding (boomerang MP4s now; video booth and 360 next). Optional: GIFs work without it.
const ffmpegPath = locateFfmpeg({ resourcesDir: app.isPackaged ? process.resourcesPath : undefined, appDir: app.getAppPath() })
const ffmpeg = ffmpegPath ? new Ffmpeg(ffmpegPath) : undefined

// 360 booth: a GoPro found automatically on USB. DSLR_SNAP_FAKE_GOPRO=1 (development) serves a
// fake camera that "records" ffmpeg test clips, to try the whole flow without one.
let fakeGoProBase: string | null = null
const gopro = new GoPro({ discover: () => fakeGoProBase ?? findWiredGoPro() })
async function startGoPro(): Promise<void> {
  if (!app.isPackaged && process.env.DSLR_SNAP_FAKE_GOPRO === '1' && ffmpeg) {
    const clips = join(userData, 'fake-gopro')
    await mkdir(clips, { recursive: true })
    const fake = new FakeGoPro(async (seconds) => {
      const out = join(clips, `${Date.now()}.mp4`)
      await ffmpeg.run(['-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=120', '-t', String(seconds), ...encoderArgs(await ffmpeg.h264()), out])
      return readFileSync(out)
    })
    fakeGoProBase = await fake.start()
  }
  gopro.on('status', () => void broadcastDevices())
  gopro.start()
}

// 360 overlays (PNG with transparency) and music, imported by the operator.
const assetsDir = join(userData, 'assets')
function assetPath(id: string): string {
  if (!ASSET_ID.test(id)) throw new Error('Unknown file')
  return join(assetsDir, id.startsWith('ov-') ? `${id}.png` : `${id}.audio`)
}

// AI backgrounds: the MODNet model ships next to the app (npm run fetch-models in development).
setArtStyleDir(app.isPackaged ? join(process.resourcesPath, 'models') : join(app.getAppPath(), 'resources', 'models'))
const aiModel = setPortraitModel(app.isPackaged ? join(process.resourcesPath, 'models', 'modnet.onnx') : join(app.getAppPath(), 'resources', 'models', 'modnet.onnx'))

/** Backgrounds scaled for the live view, so each frame doesn't decode a 3600 px file. */
const liveBackgrounds = new Map<string, Promise<Buffer>>()
const liveBackground = (id: string) => {
  let b = liveBackgrounds.get(id)
  if (!b) {
    b = sharp(backgroundPath(id)).rotate().resize({ width: 800, height: 800, fit: 'inside' }).jpeg().toBuffer()
    liveBackgrounds.set(id, b)
  }
  return b
}

// ---------- green-screen backgrounds ----------
const backgroundsDir = join(userData, 'backgrounds')
function backgroundPath(id: string): string {
  if (!BACKGROUND_ID.test(id)) throw new Error('Unknown background')
  return join(backgroundsDir, `${id}.jpg`)
}

/** The mock camera follows the active event's backdrop, so green-screen events can be tried without a studio. */
function syncMockBackdrop(): void {
  if (!(camera instanceof MockCamera)) return
  const id = db.getActiveEventId()
  const backdrop = (id && db.getEvent(id)?.backdrop) || 'none'
  camera.backdrop = backdrop === 'ai' ? 'none' : backdrop
}

/** Previews and test prints show where the guest's QR goes; this link just opens the website. */
const SAMPLE_QR_URL = 'https://dslrsnap.com'

const IMPORTED_ID = /^imported-[0-9a-f]{8}$/

/** Imported artwork always lives at a path derived from the template id, so the renderer never supplies file paths. */
function artworkPath(id: string): string {
  if (!IMPORTED_ID.test(id)) throw new Error('Not an imported template.')
  return join(userData, 'templates', `${id}.png`)
}

/**
 * Rebuilds a template from renderer data, keeping only what the editor may change. Imported
 * artwork comes from the template's id; a drawn template (a built-in, or a copy of one) must
 * already exist, and keeps what only the app sets, like its logo.
 */
function cleanTemplate(t: Template): Template {
  if (IMPORTED_ID.test(t.id)) return sanitizeTemplate(t, { artworkPath: artworkPath(t.id) })
  const known = db.getTemplate(t.id)
  if (!known) throw new Error('Unknown template.')
  return sanitizeTemplate(t, { keep: { logo: known.logo } })
}

async function artworkPreview(input: string | Buffer): Promise<string> {
  const png = await sharp(input).resize({ width: 480, withoutEnlargement: true }).png().toBuffer()
  return `data:image/png;base64,${png.toString('base64')}`
}

const LAYOUT_LABEL = { '2x6': '2×6 strip', '4x6': '4×6' } as const

async function prepareTemplateImport(src: string, opts: TemplateImportOptions = {}): Promise<TemplateImportDraft> {
  if (!/\.(png|jpe?g|webp)$/i.test(src)) throw new Error('Use a PNG or JPG file.')
  const meta = await sharp(src).metadata().catch(() => {
    throw new Error("Couldn't read that file. Export your design as a PNG or JPG and try again.")
  })
  if (!meta.width || !meta.height) throw new Error("Couldn't read the size of that image.")
  // EXIF orientations 5–8 are rotated 90°, so the visible width and height are swapped.
  const [w, h] = (meta.orientation ?? 1) >= 5 ? [meta.height, meta.width] : [meta.width, meta.height]
  const layout: Layout = opts.format
    ? { format: opts.format, orientation: opts.format === '2x6' ? 'portrait' : (opts.orientation ?? 'portrait') }
    : guessLayout(w, h)
  const fit = opts.fit ?? suggestFit(w, h, layout)
  const id = opts.draftId && IMPORTED_ID.test(opts.draftId) ? opts.draftId : `imported-${randomUUID().slice(0, 8)}`

  const png = await normalizeArtwork(src, layout, fit)
  const found = await detectSlots(png)
  await mkdir(join(userData, 'templates'), { recursive: true })
  await writeFile(artworkPath(id), png)

  const size = canvasSize(layout.format, layout.orientation)
  const notes: string[] = []
  if (suggestFit(w, h, layout) === 'fit') notes.push(`This design is a different shape from a ${LAYOUT_LABEL[layout.format]} print. Check the fit below.`)
  if (Math.max(w, h) < Math.max(size.w, size.h) * 0.7) notes.push(`The image is small (${w}×${h}) and may print soft. Export at ${size.w}×${size.h} or larger if you can.`)

  return {
    template: {
      id,
      name: basename(src, extname(src)).slice(0, 80),
      format: layout.format,
      orientation: layout.orientation,
      background: '#ffffff',
      ...(found.layer === 'over' ? { overlayPath: artworkPath(id) } : { backgroundPath: artworkPath(id) }),
      slots: found.slots.length ? found.slots : defaultSlots(layout),
      texts: []
    },
    artwork: await artworkPreview(png),
    source: { fileName: basename(src), width: w, height: h },
    fit,
    detection: found.method,
    notes
  }
}

function registerIpc(): void {
  handle('getActiveEvent', () => {
    const id = db.getActiveEventId()
    const event = id ? db.getEvent(id) : undefined
    const template = event ? db.getTemplate(event.templateId) : undefined
    return event && template ? { event, template } : null
  })
  handle('startSession', () => service.startSession())
  handle('capture', (sessionId: string) => service.capture(sessionId))
  handle('endSession', (sessionId: string) => service.endSession(sessionId))
  handle('eventPrintCount', (eventId: string) => db.eventPrintCount(eventId))
  /** A guest typed their email on the done screen; it's sent through the website (now, or once online). */
  handle('emailPhotos', (sessionId: string, email: string, marketing: boolean) => {
    const clean = cleanEmail(String(email ?? ''))
    if (!clean) throw new Error('That email address doesn\u2019t look right.')
    const session = db.getSession(String(sessionId))
    if (!session) throw new Error('Session not found')
    db.addGuestContact(session.eventId, session.id, clean, !!marketing)
    void guestMailer.flush()
  })
  /** The event's guest list as a CSV file the operator saves (and can hand to their client). */
  handle('exportGuestEmails', async (eventId: string) => {
    const ev = db.getEvent(eventId)
    const rows = ev ? db.guestContacts(ev.id) : []
    if (!ev || !rows.length) return null
    const res = await dialog.showSaveDialog(win!, { title: 'Save the guest list', defaultPath: `${ev.name.replace(/[\\/:*?"<>|]/g, '')} guest emails.csv`, filters: [{ name: 'CSV', extensions: ['csv'] }] })
    if (res.canceled || !res.filePath) return null
    await writeFile(res.filePath, csvForContacts(rows), 'utf8')
    return { count: rows.length, path: res.filePath }
  })
  handle('guestEmailCount', (eventId: string) => db.guestContacts(eventId).length)
  handle('finishVideo', (sessionId: string, recording: ArrayBuffer) => service.finishVideo(sessionId, new Uint8Array(recording)))
  handle('record360', (sessionId: string) => service.record360(sessionId))
  /** 360 overlay frame (PNG, kept transparent) or music, copied into the app. */
  handle('importAsset', async (kind: 'overlay' | 'music') => {
    const res = await dialog.showOpenDialog(win!, {
      title: kind === 'overlay' ? 'Choose the overlay frame (PNG with a transparent middle)' : 'Choose the music',
      properties: ['openFile'],
      filters: kind === 'overlay' ? [{ name: 'PNG image', extensions: ['png'] }] : [{ name: 'Music', extensions: ['mp3', 'm4a', 'aac', 'wav'] }]
    })
    const file = res.canceled ? undefined : res.filePaths[0]
    if (!file) return null
    await mkdir(assetsDir, { recursive: true })
    const id = `${kind === 'overlay' ? 'ov' : 'mu'}-${randomBytes(6).toString('hex')}`
    if (kind === 'overlay') await sharp(file).ensureAlpha().png().toFile(assetPath(id))
    else await writeFile(assetPath(id), readFileSync(file))
    return { id, name: basename(file) }
  })
  handle('overlayPreview', (id: string) => previewDataUrl(assetPath(id), 360))
  handle('recordBoomerang', (sessionId: string) => service.recordBoomerang(sessionId))
  handle('finish', (sessionId: string, paths: string[], key: string, opts?: { backgroundId?: string }) => service.finish(sessionId, paths, key, opts ?? {}))
  handle('importBackgrounds', async (paths?: string[]) => {
    let files = paths ?? []
    if (!files.length) {
      const res = await dialog.showOpenDialog(win!, {
        title: "Add the client's background images",
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Images (PNG, JPG)', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
      })
      files = res.canceled ? [] : res.filePaths
    }
    await mkdir(backgroundsDir, { recursive: true })
    const refs = []
    for (const f of files.slice(0, 24)) {
      const id = `bg-${randomBytes(6).toString('hex')}`
      // Flatten (transparent PNGs onto white), fix rotation, cap the size: print quality without huge files.
      await sharp(f).rotate().flatten({ background: '#ffffff' }).resize(3600, 3600, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 92 }).toFile(backgroundPath(id))
      refs.push({ id, name: basename(f, extname(f)).slice(0, 60) })
    }
    return refs
  })
  handle('backgroundImage', (id: string, width = 480) => previewDataUrl(backgroundPath(id), Math.min(1600, Number(width) || 480)))
  handle('reprint', (sessionId: string, key: string, copies: number) => service.reprint(sessionId, key, copies))
  handle('galleryList', () => service.galleryList())
  handle('galleryItem', (sessionId: string) => service.galleryItem(sessionId))
  handle('liveViewStart', () => camera.startLiveView())
  /** aiBackgroundId: AI-background events get the frame with the guest already cut out, mirrored, over the background. */
  handle('liveViewFrame', async (opts?: { aiBackgroundId?: string }) => {
    const f = await camera.getLiveViewFrame()
    if (!f) return null
    if (opts?.aiBackgroundId && aiModel.available) {
      const keyed = await aiOntoBackground(f, await liveBackground(opts.aiBackgroundId), aiModel, { shortEdge: 256, mirrorPerson: true })
      return `data:image/jpeg;base64,${keyed.toString('base64')}`
    }
    return `data:image/jpeg;base64,${f.toString('base64')}`
  })
  handle('aiAvailable', () => aiModel.available)
  handle('liveViewStop', () => camera.stopLiveView())

  handle('listEvents', () => db.listEvents())
  handle('duplicateEvent', (id: string) => db.duplicateEvent(id))
  handle('eventStats', (id: string) => db.eventStats(id))
  handle('exportEventPhotos', async (eventId: string, originals: boolean) => {
    const res = await dialog.showOpenDialog(win!, { title: 'Export photos to…', properties: ['openDirectory', 'createDirectory'], buttonLabel: 'Export here' })
    if (res.canceled || !res.filePaths[0]) return null
    const out = await exportEventPhotos(db, eventId, res.filePaths[0], { originals })
    void shell.openPath(out.folder)
    return out
  })
  handle('hasPin', () => pinLock.hasPin())
  handle('verifyPin', (pin: string) => pinLock.verify(String(pin)))
  handle('setPin', (current: string | null, next: string | null) => pinLock.setPin(current, next))
  handle('saveEvent', (e) => {
    const saved = db.saveEvent(e)
    syncMockBackdrop()
    return saved
  })
  handle('deleteEvent', (id: string) => db.deleteEvent(id))
  handle('setActiveEvent', (id: string) => {
    if (!db.getEvent(id)) throw new Error('Unknown event')
    db.setActiveEventId(id)
    syncMockBackdrop()
    void applyEventExposure()
  })
  handle('listTemplates', () => db.listTemplates())
  handle('previewTemplate', async (templateId: string, eventName: string, look?: PreviewLook) => {
    const t = db.getTemplate(templateId)
    if (!t) throw new Error('Unknown template')
    const keyed = look?.backdrop && look.backdrop !== 'none' && look.backgroundId ? look.backdrop : undefined
    const shots = keyed ? await sampleShotsBackdrop[keyed](t.slots.length) : await sampleShots(t.slots.length)
    const background = keyed ? { path: backgroundPath(look!.backgroundId!), key: keyed } : undefined
    const { composite } = await compose({ template: t, photoPaths: shots, eventName: eventName || 'Your Event', look: look?.look, skinSmoothing: look?.skinSmoothing, background, qrUrl: SAMPLE_QR_URL })
    return previewDataUrl(composite, 520)
  })
  handle('chooseTemplateFile', async () => {
    const res = await dialog.showOpenDialog(win!, {
      title: 'Import a design',
      properties: ['openFile'],
      filters: [{ name: 'Designs (PNG, JPG)', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
    })
    return res.canceled ? null : (res.filePaths[0] ?? null)
  })
  handle('prepareTemplateImport', (src: string, opts?: TemplateImportOptions) => prepareTemplateImport(src, opts))
  handle('getTemplateArtwork', async (id: string) => {
    const t = db.getTemplate(id)
    const path = t?.overlayPath ?? t?.backgroundPath
    return path && existsSync(path) ? artworkPreview(path) : null
  })
  /**
   * Saves an edited template. A built-in is never changed: it's saved as the operator's own copy.
   * `asCopy` keeps the original as it is (events using it don't change) and saves a new template.
   */
  handle('saveTemplate', async (t: Template, opts?: { asCopy?: boolean }) => {
    let clean = cleanTemplate(t)
    if (!clean.name) throw new Error('Give the template a name.')
    const imported = IMPORTED_ID.test(clean.id)
    if (imported && !existsSync(artworkPath(clean.id))) throw new Error('The design file is missing. Import it again.')
    const errors = validateTemplate(clean).filter((i) => i.level === 'error')
    if (errors.length) throw new Error(errors.map((e) => e.message).join(' '))
    const names = db.listTemplates().map((x) => x.name)
    if (opts?.asCopy) {
      const name = copyName(clean.name, names)
      if (imported) {
        const id = `imported-${randomUUID().slice(0, 8)}`
        await copyFile(artworkPath(clean.id), artworkPath(id))
        clean = sanitizeTemplate({ ...clean, id, name }, { artworkPath: artworkPath(id) })
      } else {
        clean = { ...clean, id: `${clean.id.replace(/-copy-[0-9a-f]+$/, '')}-copy-${randomBytes(3).toString('hex')}`, name }
      }
    } else if (db.isBuiltInTemplate(clean.id) && names.includes(clean.name)) {
      clean = { ...clean, name: copyName(clean.name, names) } // the copy shouldn't look like the original in lists
    }
    return db.saveTemplate(clean)
  })
  handle('templateUsers', (id: string) => db.templateUsers(id))
  handle('deleteTemplate', async (id: string) => {
    db.deleteTemplate(id)
    if (IMPORTED_ID.test(id)) await rm(artworkPath(id), { force: true })
  })
  handle('discardTemplateDraft', async (id: string) => {
    // Only unsaved imports: a saved template keeps its artwork.
    if (IMPORTED_ID.test(id) && !db.getTemplate(id)) await rm(artworkPath(id), { force: true })
  })
  handle('previewTemplateDraft', async (t: Template, eventName: string) => {
    const clean = cleanTemplate(t)
    const { composite } = await compose({ template: clean, photoPaths: await previewShots(clean.slots.length), eventName: eventName || 'Your Event', qrUrl: SAMPLE_QR_URL })
    return previewDataUrl(composite, 520)
  })
  handle('testPrintTemplate', async (t: Template) => {
    const template = cleanTemplate(t)
    const { printSheet } = await compose({ template, photoPaths: await previewShots(template.slots.length), eventName: 'Test print', qrUrl: SAMPLE_QR_URL })
    const file = join(userData, 'test-template.jpg')
    await writeFile(file, printSheet)
    await printer.print({ filePath: file, format: template.format, copies: 1, jobName: 'test-template' })
    return file
  })
  handle('listSessions', (eventId: string) => db.listSessions(eventId))
  /** Opens the event's folder (Photos, Prints, GIFs…), or the photos folder when it has none yet. */
  handle('openEventFolder', async (eventId?: string) => {
    const folder = (eventId && db.getEvent(eventId)?.folder) || photosRoot()
    await mkdir(folder, { recursive: true })
    await shell.openPath(folder)
  })
  handle('photosFolder', () => ({ path: photosRoot(), chosen: !!db.getSetting('photosRoot') }))
  /** pick: show a folder dialog; otherwise confirm the current (default) folder. New events use it; existing ones stay put. */
  handle('setPhotosFolder', async (pick: boolean) => {
    let folder = photosRoot()
    if (pick) {
      const res = await dialog.showOpenDialog(win!, { title: 'Where should DSLR Snap save photos?', defaultPath: folder, properties: ['openDirectory', 'createDirectory'] })
      if (res.canceled || !res.filePaths[0]) return { path: photosRoot(), chosen: !!db.getSetting('photosRoot') }
      folder = basename(res.filePaths[0]) === 'DSLR Snap' ? res.filePaths[0] : join(res.filePaths[0], 'DSLR Snap')
    }
    await mkdir(folder, { recursive: true })
    db.setSetting('photosRoot', folder)
    return { path: folder, chosen: true }
  })

  handle('getDeviceSettings', () => db.getDeviceSettings())
  handle('saveDeviceSettings', async (s: DeviceSettings) => {
    const prev = db.getDeviceSettings()
    s = fromScreen(prev, s)
    db.saveDeviceSettings(s)
    if (prev.cameraDriver !== s.cameraDriver) {
      await camera.disconnect().catch(() => undefined)
      camera = makeCamera(s)
      syncMockBackdrop()
      void connectCamera()
    }
    if (prev.printerDriver !== s.printerDriver) printer = makePrinter(s)
    await broadcastDevices()
  })
  /** "My settings": the only way presets change from a screen (see fromScreen). */
  handle('saveCameraPresets', (list: SavedPreset[]) => {
    db.saveDeviceSettings({ ...db.getDeviceSettings(), cameraPresets: Array.isArray(list) ? list : [] })
    void presetSync.changed()
  })
  handle('detectPrinters', () => printer.detect())
  /**
   * Opens Windows' Printing Preferences for the printer used by `format` (where DNP keeps "2inch
   * cut"), waits until the operator presses OK or Cancel, then brings DSLR Snap back to the front.
   */
  handle('openPrinterPreferences', async (format: '4x6' | '2x6') => {
    if (process.platform !== 'win32') throw new Error('Printer settings open on the Windows booth computer.')
    const target = preferencesTarget(await printer.detect(), format === '2x6' ? '2x6' : '4x6')
    if (!target) throw new Error('No DNP printer found. Connect it by USB and switch it on.')
    await openPreferencesAndReturn(target.printer)
    return target
  })
  // One-time: a second printer entry for strips with the cut on, so 2x6 cuts and 4x6 doesn't, by itself.
  handle('setupStripCutting', async () => {
    if (process.platform !== 'win32') throw new Error('Printer setup runs on the Windows booth computer.')
    const found = await printer.detect()
    if (!found.queue4x6) throw new Error('No DNP printer found. Connect it by USB and switch it on.')
    const result = await setupStripQueue(found.queue4x6, found.installed)
    // The driver keeps the cut private: the operator ticks it once in the new entry's preferences.
    if (result.status === 'manual') await openPreferencesAndReturn(result.printer)
    else {
      if (printer instanceof WindowsPrinter) printer.refresh()
      await broadcastDevices()
    }
    await log('info', `2x6 cut queue "${result.printer}" set up (${result.status})`)
    return result
  })
  handle('reconnectCamera', async () => {
    await camera.disconnect().catch(() => undefined)
    await connectCamera()
  })
  handle('getDevices', () => devices())
  handle('getExposure', () => readExposure(camera))
  handle('setExposure', async (key: ExposureKey, value: string, eventId?: string) => {
    if (key === 'shutter' && !flashSafe([value]).length) throw new Error(`${value} is faster than the flash can sync.`)
    const state = withFlashSafeShutters(await camera.setExposure(key, value))
    rememberExposure(state.current, eventId)
    return state
  })
  handle('applyExposure', async (settings: ExposureSettings, eventId?: string) => {
    const res = await applyExposure(camera, settings)
    rememberExposure(res.state.current, eventId)
    return res
  })
  handle('testShot', () => testShot())

  handle('listPrintJobs', () => db.listPrintJobs())
  handle('retryPrintJob', (id: string) => printQueue.retry(id))
  handle('cancelPrintJob', (id: string) => printQueue.cancel(id))
  handle('markPrintJobPrinted', (id: string) => printQueue.markPrinted(id))

  handle('testPrint', async (format: PrintFormat) => {
    // Alignment chart: border at the sheet edge + safe-area box. Shows trimming and scaling at a glance.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SHEET.w}" height="${SHEET.h}">
      <rect width="100%" height="100%" fill="#fff"/>
      <rect x="4" y="4" width="${SHEET.w - 8}" height="${SHEET.h - 8}" fill="none" stroke="#e00" stroke-width="8"/>
      <rect x="36" y="36" width="${SHEET.w - 72}" height="${SHEET.h - 72}" fill="none" stroke="#06c" stroke-width="4" stroke-dasharray="20 12"/>
      ${format === '2x6' ? `<line x1="${SHEET.w / 2}" y1="0" x2="${SHEET.w / 2}" y2="${SHEET.h}" stroke="#0a0" stroke-width="4"/>` : ''}
      <text x="50%" y="48%" text-anchor="middle" font-size="64" font-family="Arial" font-weight="bold">TEST ${format}</text>
      <text x="50%" y="53%" text-anchor="middle" font-size="34" font-family="Arial">${SHEET.w}×${SHEET.h}px @300dpi · ${new Date().toLocaleString('en-GB')}</text>
      <text x="50%" y="58%" text-anchor="middle" font-size="28" font-family="Arial" fill="#555">Red = sheet edge (may trim) · Blue = safe area · Green = 2" cut line</text>
    </svg>`
    const file = join(userData, `test-${format}.jpg`)
    await sharp(Buffer.from(svg)).jpeg({ quality: 95 }).withMetadata({ density: 300 }).toFile(file)
    await printer.print({ filePath: file, format, copies: 1, jobName: `test-${format}` })
    return file
  })
  handle('accountState', () => account.state())
  handle('accountSignIn', () => account.startSignIn())
  handle('accountUpgrade', () => account.upgrade())
  handle('accountTrialReminder', (email: string) => account.setTrialReminder(String(email ?? '')))
  handle('accountRedeemCode', (code: string) => account.redeemCode(String(code)))
  handle('accountRefresh', async () => {
    await account.refresh()
    await account.refreshTrial()
    return account.state()
  })
  handle('accountSignOut', () => account.signOut())
  handle('setupInfo', () => setupTransfer.info())
  handle('setupSave', (includePin: boolean) => setupTransfer.save(!!includePin))
  handle('setupCopy', (what: { templates: boolean; prefs: boolean; pin: boolean }) =>
    setupTransfer.copy({ templates: !!what?.templates, prefs: !!what?.prefs, pin: !!what?.pin }))
  handle('openAccountWebsite', (page: 'account' | 'pricing' | 'support') =>
    shell.openExternal(page === 'pricing' ? `${ACCOUNT_URL}/#pricing` : page === 'support' ? `${ACCOUNT_URL}/account/support` : `${ACCOUNT_URL}/account`)
  )
  handle('newPaperRoll', async (capacity: number) => {
    const paper = db.newPaperRoll(Number(capacity))
    await broadcastDevices()
    return paper
  })
  handle('eventGalleryLink', async (eventId: string) => {
    if (!(gallery instanceof HostedGallery)) throw new Error('The host gallery needs the DSLR Snap cloud (sign in under Account).')
    if (!gallery.enabled) throw new Error('Sign in with an active plan under Account to share the host gallery.')
    const url = await gallery.eventLink(eventId)
    return { url, qr: await QRCode.toDataURL(url, { margin: 1, width: 360 }) }
  })
  handle('diskFree', async () => {
    await mkdir(photosRoot(), { recursive: true })
    const s = await statfs(photosRoot())
    return s.bavail * s.bsize
  })
  handle('appInfo', () => ({ version: app.getVersion(), dataDir: photosRoot(), logFile }))
  handle('remoteInfo', () => remoteInfo())
  handle('remoteSetEnabled', async (on: boolean) => {
    db.setSetting('remote', JSON.stringify({ ...remoteSettings(), enabled: !!on }))
    await applyRemote()
    return remoteInfo()
  })
  handle('stationInfo', () => stationInfo())
  handle('stationSetEnabled', async (on: boolean) => {
    db.setSetting('station', JSON.stringify({ ...stationSettings(), enabled: !!on }))
    await applyRemote()
    return stationInfo()
  })
  handle('stationNewLink', async () => {
    db.setSetting('station', JSON.stringify({ ...stationSettings(), key: randomBytes(16).toString('hex') }))
    await applyRemote()
    return stationInfo()
  })
  handle('stationOpenScreen', () => openStationScreen())
  handle('remoteNewLink', async () => {
    db.setSetting('remote', JSON.stringify({ ...remoteSettings(), key: randomBytes(16).toString('hex') }))
    await applyRemote()
    return remoteInfo()
  })
  handle('setPaused', (paused: boolean) => setPaused(!!paused))
  handle('setBoothShowing', (showing: boolean) => {
    boothShowing = !!showing
    applyBoothLock(!!showing)
    if (showing) win?.webContents.send('booth:paused', boothPaused) // a fresh booth screen picks up the pause
  })
  handle('quit', () => {
    allowQuit = true
    app.quit()
  })
  handle('updateState', async () => ({ status: updates?.state() ?? { state: 'off' }, blocker: await updateBlocker() }))
  handle('updateCheck', () => updates?.check(true))
  handle('updateInstall', async () => {
    const blocker = await updateBlocker()
    if (blocker) throw new Error(blocker)
    allowQuit = true
    updates?.installNow()
  })
}

// ---------- phone remote ----------
const REMOTE_PORT = 8765
let boothPaused = false
let remote: RemoteServer | undefined

function remoteSettings(): { enabled: boolean; key: string } {
  const saved = db.getSetting('remote')
  if (saved) return JSON.parse(saved)
  const fresh = { enabled: false, key: randomBytes(16).toString('hex') }
  db.setSetting('remote', JSON.stringify(fresh))
  return fresh
}

/** The computer's address on the venue network (first non-internal IPv4). */
function lanAddress(): string | undefined {
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) return a.address
  }
  return undefined
}

/** Opens Windows' Printing Preferences for a printer, waits for OK/Cancel, then brings the app back. */
async function openPreferencesAndReturn(printerName: string): Promise<void> {
  const { file, args } = printerPreferencesCommand(printerName)
  await new Promise<void>((resolve) => execFile(file, args, { windowsHide: false }, () => resolve()))
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore()
    // Windows won't let an app grab focus outright; briefly going on top brings it forward.
    win.setAlwaysOnTop(true)
    win.show()
    win.focus()
    win.setAlwaysOnTop(false)
  }
  if (printer instanceof WindowsPrinter) printer.refresh()
  await broadcastDevices()
}

function setPaused(paused: boolean): void {
  boothPaused = paused
  win?.webContents.send('booth:paused', paused)
}

async function remoteStatus(): Promise<RemoteStatus> {
  const d = await devices()
  const eventId = db.getActiveEventId()
  const event = eventId ? db.getEvent(eventId) : undefined
  const stats = event ? db.eventStats(event.id) : undefined
  return {
    eventName: event?.name ?? null,
    eventMode: event?.mode ?? null,
    paused: boothPaused,
    // The camera that matters for this booth type: the GoPro for 360, the DSLR otherwise.
    camera:
      event?.mode === '360'
        ? { state: d.gopro.state === 'recording' ? 'busy' : d.gopro.state, detail: d.gopro.state === 'ready' ? 'GoPro (USB)' : d.gopro.message }
        : { state: d.camera.state, detail: d.camera.state === 'ready' ? d.camera.model : d.camera.message },
    printer: { state: d.printer.state, detail: d.printer.message ?? d.printer.printerName, waiting: d.printer.queueLength },
    paper: d.paper ? { remaining: d.paper.remaining, capacity: d.paper.capacity } : null,
    guests: stats?.sessions ?? 0,
    prints: stats?.prints.sent ?? 0,
    failedJobs: db.listPrintJobs().filter((j) => j.status === 'failed' || j.status === 'needs_check').slice(0, 10).map((j) => ({ id: j.id, at: j.createdAt, error: j.lastError })),
    recent: event ? db.listSessions(event.id, 30).filter((x) => x.status === 'complete').slice(0, 6).map((x) => ({ id: x.id, at: x.createdAt })) : []
  }
}

async function remoteAct(a: RemoteAction): Promise<void> {
  // The booth screen decides: it only starts from its start screen, so a second press can't cut a spin short.
  if (a.action === 'start') win?.webContents.send('booth:remoteStart')
  else if (a.action === 'end') win?.webContents.send('booth:remoteEnd')
  else if (a.action === 'pause' || a.action === 'resume') setPaused(a.action === 'pause')
  else if (a.action === 'retry') await printQueue.retry(a.jobId)
  else service.reprint(a.sessionId, randomUUID(), 1)
}

async function remoteThumb(sessionId: string): Promise<Buffer | null> {
  const s = db.getSession(sessionId)
  if (!s?.compositePath) return null
  const thumb = thumbPathFor(s.compositePath)
  return existsSync(thumb) ? readFileSync(thumb) : null
}

// ---------- sharing station (guests' tablet or second screen) ----------
let stationWin: BrowserWindow | null = null

function stationSettings(): { enabled: boolean; key: string } {
  const saved = db.getSetting('station')
  if (saved) return JSON.parse(saved)
  const fresh = { enabled: false, key: randomBytes(16).toString('hex') }
  db.setSetting('station', JSON.stringify(fresh))
  return fresh
}

const station = stationDeps({
  activeEvent: () => {
    const id = db.getActiveEventId()
    return id ? db.getEvent(id) : undefined
  },
  sessions: (eventId) => db.listSessions(eventId, 200),
  session: (id) => db.getSession(id),
  licensed: () => account.state().mode === 'licensed',
  addGuestEmail: (s, email, marketing) => {
    db.addGuestContact(s.eventId, s.id, email, marketing)
    void guestMailer.flush()
  }
})

/** One small server on the venue network serves both the operator remote (/r/) and the sharing station (/s/). */
async function applyRemote(): Promise<void> {
  const cfg = remoteSettings()
  const st = stationSettings()
  if (!cfg.enabled && !st.enabled) {
    await remote?.stop()
    stationWin?.close()
    return
  }
  remote ??= new RemoteServer({ status: remoteStatus, act: remoteAct, thumb: remoteThumb }, null)
  remote.setKey(cfg.enabled ? cfg.key : null)
  remote.setStation(station, st.enabled ? st.key : null)
  if (!st.enabled) stationWin?.close()
  if (!remote.port) await remote.start(REMOTE_PORT).catch(() => remote!.start(0)) // port taken: any free one
}

async function stationInfo(): Promise<{ enabled: boolean; url?: string; qr?: string; problem?: string; screens: number }> {
  const st = stationSettings()
  const screens = screen.getAllDisplays().length
  if (!st.enabled) return { enabled: false, screens }
  const ip = lanAddress()
  if (!remote?.port) return { enabled: true, screens, problem: "The sharing station couldn't start. Turn it off and on again." }
  if (!ip) return { enabled: true, screens, problem: 'Not on a network, so a tablet can\u2019t reach it. A second screen plugged into this computer still works.' }
  const url = `http://${ip}:${remote.port}/s/${st.key}`
  return { enabled: true, url, screens, qr: await QRCode.toDataURL(url, { margin: 1, width: 360 }) }
}

/** Shows the station full screen on a second display plugged into this computer. */
function openStationScreen(): void {
  const st = stationSettings()
  if (!st.enabled || !remote?.port) throw new Error('Turn on the sharing station first.')
  const main = win ? screen.getDisplayMatching(win.getBounds()) : screen.getPrimaryDisplay()
  const other = screen.getAllDisplays().find((d) => d.id !== main.id)
  if (!other) throw new Error('Plug in a second screen first (and set Windows to "Extend these displays").')
  if (stationWin && !stationWin.isDestroyed()) {
    stationWin.setBounds(other.bounds)
    stationWin.show()
    return
  }
  stationWin = new BrowserWindow({
    ...other.bounds,
    fullscreen: true,
    autoHideMenuBar: true,
    backgroundColor: '#0b0b0f',
    title: 'DSLR Snap · Your photos',
    // A plain web page from our own server: no preload, no Node, nothing of the app reachable.
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: !app.isPackaged }
  })
  const url = `http://127.0.0.1:${remote.port}/s/${st.key}`
  stationWin.webContents.on('will-navigate', (e, to) => {
    if (!to.startsWith(url)) e.preventDefault()
  })
  stationWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  stationWin.on('closed', () => (stationWin = null))
  void stationWin.loadURL(url)
}

async function remoteInfo(): Promise<{ enabled: boolean; url?: string; qr?: string; problem?: string }> {
  const cfg = remoteSettings()
  if (!cfg.enabled) return { enabled: false }
  const ip = lanAddress()
  if (!ip || !remote?.port) return { enabled: true, problem: 'This computer is not on a network. Connect it to the venue Wi-Fi or a phone hotspot.' }
  const url = `http://${ip}:${remote.port}/r/${cfg.key}`
  return { enabled: true, url, qr: await QRCode.toDataURL(url, { margin: 1, width: 360 }) }
}

// Kiosk lock: while guests are on the booth screen, the window covers the taskbar and ignores
// close/quit/reload shortcuts. Only the installed app locks, so development stays usable.
let boothLocked = false
let boothShowing = false
let allowQuit = false

/** Why "Restart to update" must wait (guests on screen, prints or a recording in flight), or null. */
async function updateBlocker(): Promise<string | null> {
  const d = await devices()
  return installBlocker({ boothShowing, printsWaiting: d.printer.queueLength ?? 0, recording: d.gopro.state === 'recording' })
}
function applyBoothLock(boothShowing: boolean): void {
  const lock = shouldLock({ packaged: app.isPackaged, boothShowing, kioskLock: db.getDeviceSettings().kioskLock })
  if (lock === boothLocked) return
  boothLocked = lock
  win?.setKiosk(lock)
}

// Video guestbook: allow the booth's own page to use the webcam and microphone (nothing else asks).
// DSLR_SNAP_FAKE_MEDIA=1 (development) swaps in Chromium's test camera and tone.
if (!app.isPackaged && process.env.DSLR_SNAP_FAKE_MEDIA === '1') {
  app.commandLine.appendSwitch('use-fake-device-for-media-stream')
  app.commandLine.appendSwitch('use-fake-ui-for-media-stream')
}

function createWindow(): void {
  // Installed builds take their icon from the .exe (resources/icon.ico); development shows the PNG.
  const devIcon = app.isPackaged ? undefined : join(app.getAppPath(), 'resources', 'icon.png')
  if (devIcon && process.platform === 'darwin') app.dock?.setIcon(devIcon)
  // No hidden app menu on the kiosk (Alt would reveal Reload / Zoom / DevTools to guests).
  // Windows only: on macOS the menu carries copy/paste for development.
  if (app.isPackaged && process.platform !== 'darwin') Menu.setApplicationMenu(null)
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    icon: devIcon,
    fullscreen: app.isPackaged, // kiosk-like on the Surface; windowed while developing
    autoHideMenuBar: true,
    backgroundColor: '#0b0b0f',
    // SECURITY 14 Dec 2026: devTools off in the installed app. The booth is a public kiosk:
    // Alt shows the hidden menu → View → Toggle Developer Tools, and from DevTools a guest
    // could call any booth:* IPC (export guest emails, delete events) without the operator PIN.
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: false, contextIsolation: true, nodeIntegration: false, devTools: !app.isPackaged }
  })
  win.webContents.session.setPermissionRequestHandler((wc, permission, done) => done(permission === 'media' && wc === win?.webContents))
  win.webContents.session.setPermissionCheckHandler((wc, permission) => permission === 'media' && wc === win?.webContents)
  // Block navigation away from the app and pop-ups.
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('before-input-event', (e, input) => {
    if (boothLocked && isBlockedWhileLocked(input)) e.preventDefault()
  })
  win.on('close', (e) => {
    if (boothLocked && !allowQuit) e.preventDefault()
  })
  win.on('session-end', () => (allowQuit = true)) // Windows shutting down
  win.webContents.on('render-process-gone', (_e, d) => void log('error', `renderer gone: ${d.reason}`))

  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

async function openDeepLink(link: string): Promise<void> {
  if (!account) {
    pendingDeepLink = link
    return
  }
  try {
    await account.handleDeepLink(link)
  } catch (e) {
    await log('warn', `sign-in link: ${e instanceof Error ? e.message : e}`)
    win?.webContents.send('booth:accountError', e instanceof Error ? e.message : String(e))
  }
}

// macOS delivers links here (also on cold start, before ready).
app.on('open-url', (e, link) => {
  e.preventDefault()
  void openDeepLink(link)
})

app.on('second-instance', (_e, argv) => {
  const link = deepLinkIn(argv)
  if (link) void openDeepLink(link)
  if (win) {
    if (win.isMinimized()) win.restore()
    win.focus()
  }
})

app.whenReady().then(async () => {
  await mkdir(join(userData, 'data'), { recursive: true })
  db = new BoothDatabase(join(userData, 'data', 'booth.db'))
  const settings = db.getDeviceSettings()
  camera = makeCamera(settings)
  printer = makePrinter(settings)
  printQueue = new PrintQueue(db, () => printer)
  printQueue.on('changed', () => {
    win?.webContents.send('booth:printJobs')
    void broadcastDevices()
  })
  printQueue.on('jobFailed', (id: string, e: unknown) => {
    void log('error', `print job ${id} failed: ${e}`)
    if (printerAlerts.allow(Date.now())) sendAlert('printer_error', { message: String(e instanceof Error ? e.message : e).slice(0, 200) })
  })
  setInterval(watchCamera, 15_000)
  printQueue.on('changed', () => void checkPaperAlert())
  pinLock = new PinLock(db)
  account = new AccountService({
    store: { get: (k) => db.getSetting(k), set: (k, v) => db.setSetting(k, v) },
    secrets: {
      encrypt: (s) => (safeStorage.isEncryptionAvailable() ? `v1:${safeStorage.encryptString(s).toString('base64')}` : `plain:${s}`),
      decrypt: (s) => (s.startsWith('v1:') ? safeStorage.decryptString(Buffer.from(s.slice(3), 'base64')) : s.replace(/^plain:/, ''))
    },
    accountUrl: ACCOUNT_URL,
    publicKey: import.meta.env.MAIN_VITE_LICENCE_PUBLIC_KEY ?? '',
    packaged: app.isPackaged,
    machineHash: await machineHash(),
    deviceName: hostname(),
    openExternal: (url) => shell.openExternal(url),
    log: (level, m) => void log(level, `account: ${m}`)
  })
  account.on('changed', () => win?.webContents.send('booth:account', account.state()))
  // "My settings" follow the account: synced after sign-in, with every licence refresh and on each change.
  presetSync = new PresetSync({
    call: (path, body) => account.call(path, body),
    getPresets: () => db.getDeviceSettings().cameraPresets ?? [],
    setPresets: (cameraPresets) => db.saveDeviceSettings({ ...db.getDeviceSettings(), cameraPresets }),
    store: { get: (k) => db.getSetting(k), set: (k, v) => db.setSetting(k, v) },
    log: (level, m) => void log(level, m)
  })
  account.on('changed', () => account.state().signedIn && void presetSync.sync())
  guestMailer = new GuestMailer({
    pending: () => db.pendingGuestEmails(),
    markSent: (id) => db.markGuestEmail(id, { sent: true }),
    markFailed: (id, error) => db.markGuestEmail(id, { error }),
    call: (path, body) => account.call(path, body),
    log: (level, m) => void log(level, m)
  })
  setInterval(() => void guestMailer.flush(), 60_000)
  account.on('changed', () => account.state().signedIn && void guestMailer.flush())
  setupTransfer = new SetupTransfer({
    call: (path, body) => account.call(path, body),
    computerName: hostname(),
    templates: () => db.listTemplates(),
    builtInIds: new Set(BUILT_IN_TEMPLATES.map((t) => t.id)),
    readArtwork: (id) => readFile(artworkPath(id)),
    writeArtwork: async (id, png) => {
      await mkdir(dirname(artworkPath(id)), { recursive: true })
      await writeFile(artworkPath(id), png)
      return artworkPath(id)
    },
    saveTemplate: (t) => void db.saveTemplate(t),
    prefs: () => ({ kioskLock: db.getDeviceSettings().kioskLock, pedalKey: db.getDeviceSettings().pedalKey }),
    setPrefs: (p) => db.saveDeviceSettings({ ...db.getDeviceSettings(), ...p }),
    pinHash: () => db.getSetting('operator_pin'),
    setPinHash: (h) => db.setSetting('operator_pin', h)
  })
  updates = new Updates(app.isPackaged, (level, m) => void log(level, `updates: ${m}`))
  updates.on('changed', (s) => win?.webContents.send('booth:update', s))
  updates.start()
  // Developer override: a Supabase service key in .env uploads straight to storage (own booths only).
  // Otherwise photos go through dslrsnap.com, which checks the booth's sign-in and plan.
  const devGallery = galleryFromEnv(process.env)
  gallery = devGallery.enabled
    ? devGallery
    : new HostedGallery({
        accountUrl: account.accountUrl,
        credentials: () => account.apiCredentials(),
        allowed: () => account.state().mode === 'licensed',
        event: (id) => db.getEvent(id)
      })
  uploadQueue = new UploadQueue(db, gallery)
  uploadQueue.on('changed', () => void broadcastDevices())
  service = new BoothService({
    db,
    photosRoot,
    camera: () => camera,
    printQueue,
    uploadQueue,
    gallery,
    log: (level, m) => void log(level, m),
    watermark: () => account.watermark(),
    blocked: () => account.blocked(),
    backgroundPath,
    ffmpeg,
    gopro,
    assetPath,
    // Print package nearly used up / used up: tell the operator once each (the website also dedupes).
    onPrintPackage: (ev, used) => {
      const state = packageState(ev.printLimit, used)
      const key = `${ev.id}:${ev.printLimit}:${state}`
      if (state !== 'ok' && !packageAlerted.has(key)) {
        packageAlerted.add(key)
        sendAlert('print_limit', { used, limit: ev.printLimit })
      }
    }
  })

  registerIpc()
  createWindow()

  // Event hardware must not sleep mid-party.
  powerSaveBlocker.start('prevent-display-sleep')
  syncMockBackdrop()
  void connectCamera()
  void printQueue.drain()
  uploadQueue.start()
  devicesTimer = setInterval(() => void broadcastDevices(), 5000)
  account.start()
  void applyRemote().catch((e) => log('warn', `phone remote: ${e}`))
  void startGoPro().catch((e) => log('warn', `gopro: ${e}`))
  if (pendingDeepLink) void openDeepLink(pendingDeepLink)
  await log('info', `started v${app.getVersion()} · gallery ${gallery.enabled ? 'on' : 'off'} · ffmpeg ${ffmpegPath ?? 'missing'} · ai ${aiModel.available ? 'on' : 'off'}`)
})

app.on('window-all-closed', () => app.quit())
app.on('before-quit', () => {
  allowQuit = true
  shuttingDown = true
  clearInterval(devicesTimer)
  printQueue?.stop()
  uploadQueue?.stop()
  account?.stop()
  updates?.stop()
  gopro.stop()
  void remote?.stop()
  void camera?.disconnect()
  db?.close()
})
